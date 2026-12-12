import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import { CONTAINER_MAX_RETRIES, CONTAINER_RETRY_MS, DEBOUNCE_MS, INITIAL_SCAN_LIMIT, MAX_IMAGES } from '@/lib/constants';
import type { NormalizedMessage } from '@/lib/types';
import type { PlatformAdapter } from './adapters/types';
import { MessageMarks } from './ui/messageMarks';
import { findFullWidthRow, SCAN_LINE_HOST_CLASS, ScanStartLine } from './ui/scanStartLine';

export interface ObserverHooks {
  isActive(): boolean;
  /** Messages newly collected (or whose content changed) inside the scan scope, newest first. */
  onMessages?(msgs: NormalizedMessage[]): void;
  onPreview?(latest: NormalizedMessage): void;
}

export interface ObserverHandle {
  /** Re-attach after settings or location change. */
  refresh(): void;
  /** Ticked messages from the green line down, oldest first. Survives rows being unmounted on scroll. */
  collected(): NormalizedMessage[];
  /** All collected messages below the line, ticked or not. */
  total(): number;
  /** Untick / tick a collected message (same as clicking its green circle). */
  toggle(id: string): void;
  setIncluded(id: string, included: boolean): void;
  /** Same as dropping the green line at viewport Y. */
  moveStartTo(clientY: number): void;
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

/**
 * Scan scope: when protection turns on for a conversation, the start is fixed at the 50th newest message
 * (marked with a green line). Messages from there down are collected once into an ordered store, plus every
 * new message that arrives below. Messages are only collected for the Side Panel; nothing is analysed here.
 * Older messages loaded above the line are never read, and scrolling (which makes the chat app mount and
 * unmount rows) never moves the start or changes what has been collected.
 */
export function startObserver(adapter: PlatformAdapter, ctx: ContentScriptContext, hooks: ObserverHooks): ObserverHandle {
  let observer: MutationObserver | undefined;
  let timer: number | undefined;
  let retryId: number | undefined;
  let container: HTMLElement | null = null;
  // The start is the exact row the line sits on; its id is only a fallback when the app re-renders that row.
  let startEl: HTMLElement | null = null;
  let startId: string | null = null;
  // Ids of every message inside the scope (incoming and own), used to find the scope again after re-renders.
  let scopeIds = new Set<string>();
  // Collected messages (other side only) in conversation order, keyed by message id.
  let store = new Map<string, { msg: NormalizedMessage; sig: string }>();
  // Messages the user unticked: still in scope, but left out of the Side Panel.
  let excluded = new Set<string>();
  const line = new ScanStartLine({ onDrop: (y) => moveStartTo(y) });
  const marks = new MessageMarks((id) => toggle(id));

  const reset = () => {
    startEl = null;
    startId = null;
    scopeIds = new Set();
    store = new Map();
    excluded = new Set();
    marks.clear();
  };

  const included = () => [...store.values()].map((e) => e.msg).filter((m) => !excluded.has(m.id));
  const photoOnly = (m: NormalizedMessage) => m.images.length > 0 && !m.text.trim() && !m.links.length;
  const imagesUsed = () => included().reduce((n, m) => n + m.images.length, 0);
  /**
   * Only MAX_IMAGES photos go to the Side Panel. Photo-only messages past the limit (walking down from the line)
   * start unticked, like a message the user left out. Unticking a photo never ticks another one: the user picks.
   */
  const enforceImageLimit = () => {
    for (const id of imageOverflow(included())) excluded.add(id);
  };
  /** Unticked photo-only message that cannot be ticked now: the limit is reached. */
  const isLimited = (m: NormalizedMessage) => excluded.has(m.id) && photoOnly(m) && imagesUsed() >= MAX_IMAGES;

  /** One tick circle per collected (incoming) row from the line down; none above the line or on own rows. */
  const syncMarks = (allEls: HTMLElement[], parsed: (NormalizedMessage | null)[], fromIdx: number) => {
    const keep = new Set<HTMLElement>();
    if (container && fromIdx !== -1) {
      for (let i = fromIdx; i < allEls.length; i++) {
        const m = parsed[i];
        if (!m?.isIncoming || !store.has(m.id)) continue;
        const row = findFullWidthRow(allEls[i]!, container);
        keep.add(row);
        marks.ensure(row, m.id, !excluded.has(m.id), allEls[i]!, isLimited(store.get(m.id)!.msg));
      }
    }
    marks.retain(keep);
  };

  const toggle = (id: string) => {
    const entry = store.get(id);
    if (!entry || isLimited(entry.msg)) return; // limit reached: untick another photo first
    if (excluded.has(id)) excluded.delete(id);
    else excluded.add(id);
    schedule(); // refresh circles and the line count
    notifyPanel(store.get(id)!.msg);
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

  const flush = () => {
    timer = undefined;
    if (!hooks.isActive() || !container?.isConnected) return;
    const allEls = adapter.findMessageElements(container);
    const parsed = allEls.map((el) => adapter.parse(el));

    if (startId === null) {
      // First pass for this conversation: fix the start at the 50th newest message.
      const firstIdx = pickStartIndex(allEls.length);
      const offset = parsed.slice(firstIdx).findIndex(Boolean);
      if (offset === -1) return line.hide();
      startEl = allEls[firstIdx + offset]!;
      startId = parsed[firstIdx + offset]!.id;
    }

    const startIdx = findStartIndex(allEls, parsed);
    if (startIdx === -1) {
      // Every in-scope row is unmounted (user scrolled far away). Keep what was collected; wait for them.
      line.detach();
      syncMarks(allEls, parsed, -1);
      return;
    }
    const lineEl = startEl?.isConnected && allEls[startIdx] === startEl ? startEl : null;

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
    enforceImageLimit();
    if (lineEl) line.show(lineEl, container, included().length);
    else line.detach(); // start row unmounted while scrolling; never move the line elsewhere
    syncMarks(allEls, parsed, startIdx);
    if (!fresh.length) return;
    fresh.reverse(); // newest first
    hooks.onMessages?.(fresh);
    notifyPanel(fresh[0]!);
  };

  /**
   * The user dragged the green line and dropped it at viewport Y. The new start is the first message whose
   * middle is below the drop point. The collection is rebuilt from the rendered rows from there down; messages
   * collected earlier whose rows are not rendered right now (scrolled away below) are kept after them.
   */
  const moveStartTo = (clientY: number) => {
    if (!hooks.isActive() || !container?.isConnected) return;
    const allEls = adapter.findMessageElements(container);
    const parsed = allEls.map((el) => adapter.parse(el));
    const middle = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      return r.top + r.height / 2;
    };
    let newIdx = parsed.findIndex((m, i) => m && middle(allEls[i]!) >= clientY);
    if (newIdx === -1) newIdx = parsed.findLastIndex(Boolean);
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
    for (const id of [...excluded]) if (!store.has(id)) excluded.delete(id);
    enforceImageLimit();
    startEl = allEls[newIdx]!;
    startId = target.id;
    line.show(startEl, container, included().length);
    syncMarks(allEls, parsed, newIdx);
    notifyPanel(target); // tell the Side Panel to reload what is collected now
  };

  const schedule = () => {
    if (timer === undefined) timer = window.setTimeout(flush, DEBOUNCE_MS);
  };

  const stop = () => {
    observer?.disconnect();
    observer = undefined;
    window.clearTimeout(timer);
    window.clearInterval(retryId);
    timer = undefined;
    container = null;
    reset();
    line.hide();
  };

  const attach = () => {
    stop();
    if (!hooks.isActive() || ctx.isInvalid) return;
    let tries = 0;
    const checkContainer = () => {
      if (!hooks.isActive()) return stop();
      if (container?.isConnected) return;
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
      container = c;
      reset();
      observer?.disconnect();
      schedule();

      observer = new MutationObserver((mutations) => {
        if (!hooks.isActive()) return;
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
  ctx.addEventListener(window, 'wxt:locationchange', attach);
  ctx.onInvalidated(stop);
  return {
    refresh: attach,
    collected: included,
    total: () => store.size,
    toggle: (id) => toggle(id),
    setIncluded: (id, included) => {
      if (store.has(id) && excluded.has(id) === included) toggle(id);
    },
    moveStartTo: (y) => moveStartTo(y),
  };
}
