import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import { CONTAINER_MAX_RETRIES, CONTAINER_RETRY_MS, DEBOUNCE_MS, INITIAL_SCAN_LIMIT, MAX_IMAGES, MAX_TEXT_LENGTH } from '@/lib/constants';
import type { SelectionMode } from '@/lib/messages';
import type { NormalizedMessage } from '@/lib/types';
import type { PlatformAdapter } from './adapters/types';
import { type MarkLimit, MessageMarks } from './ui/messageMarks';
import { findFullWidthRow, SCAN_LINE_HOST_CLASS, ScanStartLine } from './ui/scanStartLine';

export interface ObserverHooks {
  isActive(): boolean;
  /** Messages newly collected (or whose content changed) inside the scan scope, newest first. */
  onMessages?(msgs: NormalizedMessage[]): void;
  onPreview?(latest: NormalizedMessage): void;
  /** Fired when the user switches to a different conversation within the same platform tab. */
  onConversationChange?(): void;
}

export interface ObserverHandle {
  /** Re-attach after settings or location change. */
  refresh(): void;
  /** Selected messages (from the green line down in 'latest', or user-ticked in 'custom'), oldest first. */
  collected(): NormalizedMessage[];
  /** Number of available incoming messages in scope/view. */
  total(): number;
  /** Active selection mode ('latest' = scan line, 'custom' = tick circles). */
  mode(): SelectionMode;
  /** Switch between latest 10 (green line, no circles) and custom picking (circles, no green line). */
  setMode(next: SelectionMode): void;
  /** Opaque local id of the active conversation (changes whenever the user opens a different chat). */
  conversationId(): string;
  /** Immediately check if the user switched conversations and flush the new one if needed. */
  syncConversation(): boolean;
  /** Untick / tick a collected message (same as clicking its circle). */
  toggle(id: string): void;
  setIncluded(id: string, included: boolean): void;
  /** Same as dropping the green line at viewport Y (in 'latest' mode). */
  moveStartTo(clientY: number): void;
  /** Messages in scope left unticked because their text is over MAX_TEXT_LENGTH (alone or with the others). */
  overLimit(): number;
}

/** Characters a message adds to the checked text (code points, as counted by the payload builder). */
export function textCost(m: NormalizedMessage): number {
  return Array.from(m.text.trim()).length;
}

/** Characters used by these messages once joined with line breaks. */
export function textUsed(msgs: NormalizedMessage[]): number {
  let used = 0;
  for (const m of msgs) {
    const c = textCost(m);
    if (c) used += (used ? 1 : 0) + c;
  }
  return used;
}

/** Whether `m` still fits in the text budget next to `used` characters already chosen. */
export function fitsText(used: number, m: NormalizedMessage, max = MAX_TEXT_LENGTH): boolean {
  const c = textCost(m);
  return !c || used + (used ? 1 : 0) + c <= max;
}

/**
 * Ids of messages whose text would push the checked text past MAX_TEXT_LENGTH, walking from the line down:
 * a message longer than the limit on its own never fits; otherwise the first ones that fit are kept.
 */
export function textOverflow(msgs: NormalizedMessage[], max = MAX_TEXT_LENGTH): Set<string> {
  const over = new Set<string>();
  let used = 0;
  for (const m of msgs) {
    const c = textCost(m);
    if (!fitsText(used, m, max)) over.add(m.id);
    else if (c) used += (used ? 1 : 0) + c;
  }
  return over;
}

/**
 * Ids of photo-only messages that would go past MAX_IMAGES, walking from the line down. Messages with text or
 * links always count (their text is sent; extra photos are dropped by the payload builder).
 */
export function imageOverflow(msgs: NormalizedMessage[], max = MAX_IMAGES): Set<string> {
  const over = new Set<string>();
  let used = 0;
  for (const m of msgs) {
    if (!m.images.length) continue;
    const photoOnly = !m.text.trim() && !m.links.length;
    if (photoOnly && used >= max) over.add(m.id);
    else used += m.images.length;
  }
  return over;
}

/** Index of the first message to read: the `limit`-th newest message. */
export function pickStartIndex(total: number, limit = INITIAL_SCAN_LIMIT): number {
  return Math.max(0, total - limit);
}

function isScamShieldNode(node: Node): boolean {
  return node instanceof Element && node.classList.contains(SCAN_LINE_HOST_CLASS);
}

/** Content fingerprint; used to skip unchanged elements. */
function signatureOf(m: NormalizedMessage): string {
  return [m.isIncoming ? 'in' : 'out', m.text, m.links.join('\n'), m.images.map((i) => i.src).join('\n')].join('\u0000');
}

function isNearBottom(el: HTMLElement): boolean {
  for (let cur: HTMLElement | null = el; cur; cur = cur.parentElement) {
    const { overflowY } = getComputedStyle(cur);
    if (/(auto|scroll|overlay)/.test(overflowY) && cur.scrollHeight > cur.clientHeight + 80) {
      return cur.scrollHeight - cur.scrollTop - cur.clientHeight < 120;
    }
  }
  return false;
}

function sortChronologically(msgs: NormalizedMessage[]): NormalizedMessage[] {
  return [...msgs].sort((a, b) => {
    if (a.element === b.element || !a.element.isConnected || !b.element.isConnected) return 0;
    const pos = a.element.compareDocumentPosition(b.element);
    if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
    if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    return 0;
  });
}

/**
 * Scan scope with two user-controlled modes across all 4 chat platforms:
 * - 'latest' (default): green horizontal start line at the 10th newest incoming message, no tick circles.
 * - 'custom': no horizontal line; tick circles on every visible incoming message so the user picks up to
 *   10 messages and up to 3 images.
 */
export function startObserver(adapter: PlatformAdapter, ctx: ContentScriptContext, hooks: ObserverHooks): ObserverHandle {
  let observer: MutationObserver | undefined;
  let timer: number | undefined;
  let retryId: number | undefined;
  let clickTimerA: number | undefined;
  let clickTimerB: number | undefined;
  let container: HTMLElement | null = null;
  const sessionToken = Math.random().toString(36).slice(2, 10);
  let conversationEpoch = 0;
  let currentConvKey: string | null = null;
  let currentMode: SelectionMode = 'latest';
  // Latest-mode state: start row for the green line + rolling window of incoming messages.
  let startEl: HTMLElement | null = null;
  let startId: string | null = null;
  // The user moved the line: the 10 messages right under it are the ones checked, newer ones stay unticked.
  // Not pinned (default): the line follows new messages so the 10 newest are always checked.
  let pinned = false;
  let scopeIds = new Set<string>();
  let store = new Map<string, { msg: NormalizedMessage; sig: string }>();
  let excluded = new Set<string>();
  // Custom-mode state: pool of rendered incoming messages + user's explicit selection.
  let customPool = new Map<string, NormalizedMessage>();
  let customSelected = new Map<string, NormalizedMessage>();

  const line = new ScanStartLine({
    onDrop: (y) => moveStartTo(y),
  });
  const marks = new MessageMarks((id) => toggle(id));

  const conversationId = () => `${sessionToken}:${conversationEpoch}`;

  const reset = () => {
    startEl = null;
    startId = null;
    pinned = false;
    scopeIds = new Set();
    store = new Map();
    excluded = new Set();
    customPool = new Map();
    customSelected = new Map();
    marks.clear();
  };

  const photoOnly = (m: NormalizedMessage) => m.images.length > 0 && !m.text.trim() && !m.links.length;
  /** The INITIAL_SCAN_LIMIT incoming messages right under the green line (store keeps them top-down). */
  const windowIds = () => new Set([...store.keys()].slice(0, INITIAL_SCAN_LIMIT));
  const latestIncluded = () => {
    const win = windowIds();
    return [...store.values()].map((e) => e.msg).filter((m) => win.has(m.id) && !excluded.has(m.id));
  };
  const latestImagesUsed = () => latestIncluded().reduce((n, m) => n + m.images.length, 0);
  const customImagesUsed = () => [...customSelected.values()].reduce((n, m) => n + m.images.length, 0);

  const collected = (): NormalizedMessage[] =>
    currentMode === 'custom' ? sortChronologically([...customSelected.values()]) : latestIncluded();

  const enforceImageLimit = () => {
    for (const id of textOverflow(latestIncluded())) excluded.add(id);
    for (const id of imageOverflow(latestIncluded())) excluded.add(id);
  };

  const latestLimitOf = (m: NormalizedMessage): MarkLimit => {
    if (!windowIds().has(m.id)) return 'window';
    if (textCost(m) > MAX_TEXT_LENGTH) return 'too-long';
    if (!excluded.has(m.id)) return false;
    if (!fitsText(textUsed(latestIncluded()), m)) return 'chars';
    return photoOnly(m) && latestImagesUsed() >= MAX_IMAGES ? 'images' : false;
  };
  const latestChecked = (id: string) => windowIds().has(id) && !excluded.has(id);

  const customLimitOf = (m: NormalizedMessage): MarkLimit => {
    if (customSelected.has(m.id)) return false;
    if (customSelected.size >= INITIAL_SCAN_LIMIT) return 'messages';
    if (textCost(m) > MAX_TEXT_LENGTH) return 'too-long';
    if (!fitsText(textUsed([...customSelected.values()]), m)) return 'chars';
    if (photoOnly(m) && customImagesUsed() >= MAX_IMAGES) return 'images';
    return false;
  };

  const switchConversation = (nextKey: string | null) => {
    const hadActive =
      conversationEpoch > 0 &&
      (store.size > 0 || customPool.size > 0 || startId !== null || currentConvKey !== null);
    currentConvKey = nextKey;
    currentMode = 'latest';
    conversationEpoch++;
    reset();
    line.hide();
    if (hadActive) hooks.onConversationChange?.();
  };

  const checkConversationChange = (): boolean => {
    const nextKey = adapter.getConversationKey?.() ?? null;
    if (nextKey && currentConvKey && nextKey !== currentConvKey) {
      switchConversation(nextKey);
      schedule();
      return true;
    }
    if (nextKey && !currentConvKey) currentConvKey = nextKey;
    return false;
  };

  /** Show tick circles on collected incoming messages from the green line down ('latest' mode). */
  const syncLatestMarks = (allEls: HTMLElement[], parsed: (NormalizedMessage | null)[], fromIdx: number) => {
    const keep = new Set<HTMLElement>();
    if (container && fromIdx !== -1) {
      for (let i = fromIdx; i < allEls.length; i++) {
        const m = parsed[i];
        if (!m?.isIncoming || !store.has(m.id)) continue;
        const row = findFullWidthRow(allEls[i]!, container);
        keep.add(row);
        marks.ensure(row, m.id, latestChecked(m.id), allEls[i]!, latestLimitOf(store.get(m.id)!.msg));
      }
    }
    marks.retain(keep);
  };

  /** Show tick circles on all visible incoming messages ('custom' mode). */
  const syncCustomMarks = (allEls: HTMLElement[], parsed: (NormalizedMessage | null)[]) => {
    const keep = new Set<HTMLElement>();
    if (container) {
      for (let i = 0; i < allEls.length; i++) {
        const m = parsed[i];
        if (!m?.isIncoming) continue;
        customPool.set(m.id, m);
        if (customSelected.has(m.id)) customSelected.set(m.id, m);
        const row = findFullWidthRow(allEls[i]!, container);
        keep.add(row);
        marks.ensure(row, m.id, customSelected.has(m.id), allEls[i]!, customLimitOf(m));
      }
    }
    marks.retain(keep);
  };

  const toggle = (id: string) => {
    if (currentMode === 'custom') {
      const msg = customSelected.get(id) ?? customPool.get(id);
      if (!msg || customLimitOf(msg)) return;
      if (customSelected.has(id)) customSelected.delete(id);
      else customSelected.set(id, msg);
      marks.syncStates(
        (msgId) => customSelected.has(msgId),
        (msgId) => {
          const m = customSelected.get(msgId) ?? customPool.get(msgId);
          return m ? customLimitOf(m) : false;
        },
      );
      notifyPanel(msg);
      return;
    }

    const entry = store.get(id);
    if (!entry || latestLimitOf(entry.msg)) return;
    if (excluded.has(id)) excluded.delete(id);
    else excluded.add(id);
    marks.syncStates(
      (msgId) => latestChecked(msgId),
      (msgId) => {
        const e = store.get(msgId);
        return e ? latestLimitOf(e.msg) : false;
      },
    );
    line.setCount(latestIncluded().length);
    notifyPanel(entry.msg);
  };

  const notifyPanel = (latest: NormalizedMessage) => hooks.onPreview?.(latest);

  /** Index of the start row in the current DOM, re-finding it after a re-render if needed. */
  const findStartIndex = (allEls: HTMLElement[], parsed: (NormalizedMessage | null)[]): number => {
    if (startEl?.isConnected) {
      const idx = allEls.indexOf(startEl);
      if (idx !== -1) return idx;
    }
    let idx = startId === null ? -1 : parsed.findIndex((m) => m?.id === startId);
    if (idx !== -1) {
      startEl = allEls[idx]!;
      return idx;
    }
    // Start row unmounted (scrolled away): continue from the first row already known to be in scope.
    idx = parsed.findIndex((m) => m && scopeIds.has(m.id));
    return idx;
  };

  const updateLatestScope = (allEls: HTMLElement[], parsed: (NormalizedMessage | null)[]) => {
    if (!container) return;
    if (!pinned && store.size > INITIAL_SCAN_LIMIT) {
      store = new Map([...store].slice(-INITIAL_SCAN_LIMIT));
      scopeIds = new Set(store.keys());
      startId = store.keys().next().value!;
      startEl = allEls[parsed.findIndex((m) => m?.isIncoming && m.id === startId)] ?? null;
    }
    for (const id of excluded) if (!store.has(id)) excluded.delete(id);
    enforceImageLimit();
    const idx = findStartIndex(allEls, parsed);
    if (startEl?.isConnected && allEls[idx] === startEl) line.show(startEl, container, latestIncluded().length);
    else line.detach();
    syncLatestMarks(allEls, parsed, idx);
  };

  const flush = () => {
    timer = undefined;
    if (!hooks.isActive() || !container?.isConnected) return;
    if (checkConversationChange()) {
      window.clearTimeout(timer);
      timer = undefined;
    }
    const allEls = adapter.findMessageElements(container);
    const parsed = allEls.map((el) => adapter.parse(el));

    if (currentMode === 'custom') {
      line.hide();
      syncCustomMarks(allEls, parsed);
      return;
    }

    if (startId !== null && findStartIndex(allEls, parsed) === -1 && store.size > 0 && parsed.some(Boolean) && isNearBottom(container)) {
      switchConversation(adapter.getConversationKey?.() ?? null);
    }

    if (startId === null) {
      const incoming = parsed.flatMap((m, i) => (m?.isIncoming ? [i] : []));
      const firstIdx = incoming[pickStartIndex(incoming.length)];
      if (firstIdx === undefined) return line.hide();
      startEl = allEls[firstIdx]!;
      startId = parsed[firstIdx]!.id;
    }

    const startIdx = findStartIndex(allEls, parsed);
    if (startIdx === -1) {
      // Every in-scope row is unmounted (user scrolled far away). Keep what was collected; wait for them.
      line.detach();
      syncLatestMarks(allEls, parsed, -1);
      return;
    }
    const fresh: NormalizedMessage[] = [];
    for (let i = startIdx; i < allEls.length; i++) {
      const msg = parsed[i];
      if (!msg) continue;
      scopeIds.add(msg.id);
      if (!msg.isIncoming) continue; // only the other side's messages are ever collected
      const sig = signatureOf(msg);
      if (store.get(msg.id)?.sig === sig) continue;
      store.set(msg.id, { msg, sig }); // Map keeps first-insertion order, so updates stay in place.
      fresh.push(msg);
    }
    updateLatestScope(allEls, parsed);
    const win = windowIds();
    const kept = fresh.filter((m) => win.has(m.id)).reverse(); // a message below the 10 under a moved line: not sent
    if (!kept.length) return;
    hooks.onMessages?.(kept);
    notifyPanel(kept[0]!);
  };

  const setMode = (next: SelectionMode) => {
    if (!hooks.isActive()) return;
    window.clearTimeout(timer);
    timer = undefined;
    currentMode = next;
    if (next === 'custom') {
      customPool = new Map();
      customSelected = new Map();
      line.hide();
      flush();
    } else {
      marks.clear();
      startEl = null;
      startId = null;
      pinned = false;
      scopeIds = new Set();
      store = new Map();
      excluded = new Set();
      flush();
    }
  };

  /**
   * The user dragged the green line and dropped it at viewport Y ('latest' mode).
   */
  const moveStartTo = (clientY: number) => {
    if (currentMode !== 'latest' || !hooks.isActive() || !container?.isConnected) return;
    const allEls = adapter.findMessageElements(container);
    const parsed = allEls.map((el) => adapter.parse(el));
    const candidates: Array<{ idx: number; mid: number }> = [];
    for (let i = 0; i < allEls.length; i++) {
      if (!parsed[i]) continue;
      const r = allEls[i]!.getBoundingClientRect();
      // Ignore hidden/unlaid-out rows when real geometry exists, while still working in jsdom tests.
      if (r.height > 0) candidates.push({ idx: i, mid: r.top + r.height / 2 });
    }
    let newIdx = -1;
    if (candidates.length > 0) {
      // Pick the visually highest rendered message whose midpoint sits at or below the drop point
      // (works identically for both top-down lists and Messenger's column-reverse lists).
      let bestAbove: { idx: number; mid: number } | null = null;
      let lowest: { idx: number; mid: number } = candidates[0]!;
      for (const c of candidates) {
        if (c.mid > lowest.mid) lowest = c;
        if (c.mid >= clientY && (!bestAbove || c.mid < bestAbove.mid)) bestAbove = c;
      }
      newIdx = (bestAbove ?? lowest).idx;
    } else {
      newIdx = parsed.findLastIndex(Boolean);
    }
    const target = parsed[newIdx];
    if (!target || allEls[newIdx] === startEl) return;

    const renderedIds = new Set(parsed.flatMap((m) => (m ? [m.id] : [])));
    const nextStore = new Map<string, { msg: NormalizedMessage; sig: string }>();
    const nextScope = new Set<string>();
    for (let i = newIdx; i < parsed.length; i++) {
      const m = parsed[i];
      if (!m) continue;
      nextScope.add(m.id);
      if (m.isIncoming && !nextStore.has(m.id)) nextStore.set(m.id, { msg: m, sig: signatureOf(m) });
    }
    for (const [id, entry] of store) {
      if (!renderedIds.has(id) && !nextStore.has(id)) nextStore.set(id, entry);
    }
    for (const id of scopeIds) if (!renderedIds.has(id)) nextScope.add(id);

    store = nextStore;
    scopeIds = nextScope;
    startEl = allEls[newIdx]!;
    startId = target.id;
    pinned = true;
    updateLatestScope(allEls, parsed);
    notifyPanel(target);
  };

  const schedule = () => {
    if (timer === undefined) timer = window.setTimeout(flush, DEBOUNCE_MS);
  };

  const clearClickTimers = () => {
    window.clearTimeout(clickTimerA);
    window.clearTimeout(clickTimerB);
    clickTimerA = undefined;
    clickTimerB = undefined;
  };

  const onDocumentClick = () => {
    if (!hooks.isActive() || !adapter.getConversationKey) return;
    clearClickTimers();
    clickTimerA = window.setTimeout(() => checkConversationChange(), 60);
    clickTimerB = window.setTimeout(() => checkConversationChange(), 250);
  };

  const stop = () => {
    observer?.disconnect();
    observer = undefined;
    window.clearTimeout(timer);
    window.clearInterval(retryId);
    clearClickTimers();
    document.removeEventListener('click', onDocumentClick, { capture: true });
    timer = undefined;
    container = null;
    currentMode = 'latest';
    reset();
    line.hide();
  };

  const attach = (notifyIfSwitched = false) => {
    const hadActive =
      notifyIfSwitched &&
      conversationEpoch > 0 &&
      (store.size > 0 || customPool.size > 0 || startId !== null || currentConvKey !== null);
    stop();
    if (hadActive) {
      currentConvKey = adapter.getConversationKey?.() ?? null;
      conversationEpoch++;
      hooks.onConversationChange?.();
    }
    if (!hooks.isActive() || ctx.isInvalid) return;
    if (adapter.getConversationKey) {
      document.addEventListener('click', onDocumentClick, { capture: true, passive: true });
    }
    let tries = 0;
    const checkContainer = () => {
      if (!hooks.isActive()) return stop();
      if (container?.isConnected) {
        checkConversationChange();
        return;
      }
      const c = adapter.getMessageContainer();
      if (!c) {
        if (++tries >= CONTAINER_MAX_RETRIES) {
          console.warn('[ScamShield] container unavailable', adapter.platform);
          stop();
        }
        return;
      }
      tries = 0;
      // A new container means a new conversation view: pick a fresh start line.
      const prevActive =
        conversationEpoch > 0 &&
        (store.size > 0 || customPool.size > 0 || startId !== null || currentConvKey !== null);
      container = c;
      currentConvKey = adapter.getConversationKey?.() ?? null;
      currentMode = 'latest';
      conversationEpoch++;
      reset();
      if (prevActive) hooks.onConversationChange?.();
      observer?.disconnect();
      schedule();

      observer = new MutationObserver((mutations) => {
        if (!hooks.isActive()) return;
        if (checkConversationChange()) return;
        const relevant = mutations.some((m) => {
          if (m.type === 'attributes') return m.target instanceof HTMLImageElement;
          return [...m.addedNodes].some((n) => !isScamShieldNode(n));
        });
        if (relevant) schedule();
      });
      observer.observe(c, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
    };
    checkContainer();
    retryId = ctx.setInterval(checkContainer, CONTAINER_RETRY_MS);
  };

  attach();
  ctx.addEventListener(window, 'wxt:locationchange', () => attach(true));
  ctx.onInvalidated(stop);
  return {
    refresh: () => attach(false),
    collected,
    total: () => (currentMode === 'custom' ? customPool.size : store.size),
    mode: () => currentMode,
    setMode,
    conversationId,
    syncConversation: () => {
      if (!hooks.isActive() || !container?.isConnected) return false;
      const changed = checkConversationChange();
      if (changed || (currentMode === 'latest' && store.size === 0 && startId === null)) {
        window.clearTimeout(timer);
        timer = undefined;
        flush();
      }
      return changed;
    },
    toggle: (id) => toggle(id),
    setIncluded: (id, included) => {
      if (currentMode === 'custom') {
        if (customSelected.has(id) !== included) toggle(id);
        return;
      }
      if (store.has(id) && excluded.has(id) === included) toggle(id);
    },
    moveStartTo: (y) => moveStartTo(y),
    overLimit: () => {
      const isText = (l: MarkLimit) => l === 'too-long' || l === 'chars';
      if (currentMode === 'custom') return [...customPool.values()].filter((m) => isText(customLimitOf(m))).length;
      const win = windowIds();
      return [...store.values()].filter((e) => win.has(e.msg.id) && isText(latestLimitOf(e.msg))).length;
    },
  };
}
