export const SCAN_LINE_HOST_CLASS = 'scamshield-scan-line-host';

const LINE_HEIGHT_PX = 30;
/** Undo whatever the chat app's CSS gives the host element (background, card border, padding, sizing). */
export const RESET_HOST_CSS = [
  'background:transparent', 'border:0', 'border-radius:0', 'box-shadow:none', 'outline:0', 'padding:0',
  'margin:0', 'min-width:0', 'max-width:none', 'min-height:0', 'opacity:1', 'transform:none', 'filter:none',
].map((d) => `${d} !important;`).join('');
const DRAG_THRESHOLD_PX = 4;
const EDGE_SCROLL_ZONE_PX = 48;
const EDGE_SCROLL_MAX_SPEED = 18;
// Safety net: auto-scroll stops when no pointer event has arrived for this long (release missed outside the page).
const DRAG_IDLE_STOP_MS = 6000;

const FONT = `"Inter", "Segoe UI", -apple-system, BlinkMacSystemFont, system-ui, sans-serif`;

const LINE_CSS = `
:host { all: initial; }
.inner {
  display: flex;
  align-items: center;
  gap: 10px;
  height: ${LINE_HEIGHT_PX}px;
  padding: 0 12px;
  box-sizing: border-box;
  pointer-events: none;
  user-select: none;
  font-family: ${FONT};
  transition: opacity 120ms ease;
}
.inner.dragging { opacity: 0.35; }
.line {
  flex: 1;
  height: 3px;
  border-radius: 999px;
  background: #16a34a;
  box-shadow: 0 1px 6px rgba(22, 163, 74, 0.35);
}
.label {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px 3px 8px;
  border-radius: 999px;
  border: 1.5px solid #16a34a;
  background: #f0fdf4;
  color: #166534;
  font-size: 12px;
  font-weight: 600;
  line-height: 16px;
  white-space: nowrap;
  pointer-events: auto;
  cursor: grab;
  touch-action: none;
}
.label:hover { background: #dcfce7; }
.label:active { cursor: grabbing; }
.grip { display: inline-grid; grid-template-columns: repeat(2, 3px); gap: 2px; opacity: 0.7; }
.grip i { width: 3px; height: 3px; border-radius: 50%; background: #166534; }
`;

const OVERLAY_CSS = `
:host { all: initial; }
.jump {
  position: fixed;
  z-index: 2147483645;
  display: none;
  align-items: center;
  gap: 6px;
  transform: translateX(-50%);
  padding: 6px 12px 6px 9px;
  border: 1.5px solid #16a34a;
  border-radius: 999px;
  background: #ffffff;
  color: #166534;
  font: 600 12.5px/16px ${FONT};
  box-shadow: 0 4px 14px rgba(20, 51, 33, 0.18);
  cursor: pointer;
}
.jump:hover { background: #f0fdf4; }
.jump svg { width: 16px; height: 16px; transition: transform 150ms ease; }
.jump.down svg { transform: rotate(180deg); }
.ghost {
  position: fixed;
  z-index: 2147483646;
  display: none;
  align-items: center;
  gap: 10px;
  height: ${LINE_HEIGHT_PX}px;
  padding: 0 12px;
  box-sizing: border-box;
  transform: translateY(-50%);
  pointer-events: none;
  font: 600 12px/16px ${FONT};
}
.ghost .line {
  flex: 1;
  height: 0;
  border-top: 3px dashed #16a34a;
}
.ghost .label {
  flex: none;
  padding: 3px 10px;
  border-radius: 999px;
  background: #16a34a;
  color: #ffffff;
  box-shadow: 0 2px 10px rgba(22, 163, 74, 0.4);
  white-space: nowrap;
}
`;

export interface ScanStartLineCallbacks {
  /** User dropped the line at this viewport Y: the new start is the first message below it. */
  onDrop(clientY: number): void;
}

/** Walk up from the anchor to the row that spans (almost) the whole chat width. */
export function findFullWidthRow(anchor: HTMLElement, container: HTMLElement): HTMLElement {
  const cWidth = container.getBoundingClientRect().width;
  let best = anchor;
  let cur: HTMLElement | null = anchor;
  while (cWidth > 0 && cur && cur !== container) {
    best = cur;
    if (cur.getBoundingClientRect().width >= cWidth * 0.78) return cur;
    cur = cur.parentElement;
  }
  return best;
}

/** Nearest ancestor that really scrolls vertically (Messenger's scroller can sit inside role="grid"). */
function findScrollParent(el: HTMLElement): HTMLElement | null {
  for (let cur: HTMLElement | null = el.parentElement; cur; cur = cur.parentElement) {
    const { overflowY } = getComputedStyle(cur);
    if (/(auto|scroll|overlay)/.test(overflowY) && cur.scrollHeight > cur.clientHeight + 1) return cur;
  }
  return null;
}

function isOpaque(color: string): boolean {
  const m = /rgba?\(([^)]+)\)/.exec(color);
  if (!m) return color !== 'transparent' && color !== '';
  const parts = m[1]!.split(/[\s,/]+/).filter(Boolean);
  return parts.length < 4 || Number.parseFloat(parts[3]!) >= 0.99;
}

/**
 * Plain background colour of the chat behind `el`. Gradient layers are skipped: Messenger paints its theme
 * gradient behind the whole thread and masks it with opaque rows, so anything transparent shows the gradient.
 */
/**
 * Background for the line's row. Only needed over a gradient (Messenger themes paint rows white over one, so a
 * see-through line shows a stripe of gradient). Over a plain colour the line stays transparent: the nearest
 * opaque ancestor is not always what is visible (Zalo's list is white under a grey layer, giving a white box).
 */
function lineBackground(el: HTMLElement | null): string {
  for (let cur: Element | null = el; cur; cur = cur.parentElement) {
    const cs = getComputedStyle(cur);
    if (cs.backgroundImage && cs.backgroundImage !== 'none') return surfaceColor(el);
    if (isOpaque(cs.backgroundColor)) return 'transparent';
  }
  return 'transparent';
}

function surfaceColor(el: HTMLElement | null): string {
  for (let cur: Element | null = el; cur; cur = cur.parentElement) {
    const cs = getComputedStyle(cur);
    if (cs.backgroundImage && cs.backgroundImage !== 'none') continue;
    if (isOpaque(cs.backgroundColor)) return cs.backgroundColor;
  }
  return '#ffffff';
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
}

function arrowUpIcon(): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', 'M12 19V5M5 12l7-7 7 7');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '2.4');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

/**
 * Green horizontal line marking where ScamShield starts reading messages.
 * - Inserted in the message list right above the first scanned row, so it scrolls natively with the chat.
 * - A floating "jump" button scrolls back to it when it is out of view.
 * - Press and drag its label to move the start; dropping reports the Y position to the observer.
 */
export class ScanStartLine {
  private host: HTMLDivElement | null = null;
  private inner: HTMLDivElement | null = null;
  private labelText: HTMLSpanElement | null = null;
  private overlayHost: HTMLDivElement | null = null;
  private jumpBtn: HTMLButtonElement | null = null;
  private ghost: HTMLDivElement | null = null;
  private container: HTMLElement | null = null;
  private scrollParent: HTMLElement | null = null;
  private lineVisible = true;
  private direction: 'up' | 'down' = 'up';
  // Scroller position that centres the line, remembered while it is rendered so the jump still knows where to
  // go after the chat app unmounts the start row.
  private lineScrollTop: number | null = null;
  private scrollRaf: number | null = null;
  private scrollFromLine = false;
  private dragging = false;
  private dragY = 0;
  private dragRaf: number | null = null;
  private lastPointerAt = 0;
  // Window listeners of the drag in progress (and of a running jump), removed when it ends.
  private dragCleanup: (() => void) | null = null;
  private jumpCleanup: (() => void) | null = null;
  private jumpTimer: number | undefined;
  private readonly onResize = () => this.updateJump();
  private readonly onScroll = () => {
    if (this.scrollRaf !== null) return;
    this.scrollRaf = window.requestAnimationFrame(() => {
      this.scrollRaf = null;
      this.updateJump();
    });
  };

  constructor(private readonly callbacks: ScanStartLineCallbacks) {}

  show(anchor: HTMLElement, container: HTMLElement, count: number) {
    this.setContainer(container);
    const row = findFullWidthRow(anchor, container);
    const parent = row.parentElement;
    if (!parent) return this.detach();
    const host = this.ensureHost();
    if (this.dragging) {
      // Never move the line during a drag: moving the node would drop its pointer capture.
      if (this.labelText) this.labelText.textContent = `ScamShield kiểm tra từ đây · ${count} tin`;
      return;
    }
    const inPlace =
      host.parentElement === parent && (host.nextElementSibling === row || host.previousElementSibling === row);
    if (!inPlace) {
      parent.insertBefore(host, row);
      // Lists laid out bottom-up (column-reverse) need the line after the row to appear above it.
      if (host.getBoundingClientRect().top > row.getBoundingClientRect().top) row.after(host);
      host.style.setProperty('background', lineBackground(parent), 'important');
    }
    if (this.labelText) this.labelText.textContent = `ScamShield kiểm tra từ đây · ${count} tin`;
    this.updateJump();
  }

  /** Start row is not rendered right now (scrolled away): drop the line but keep the jump button. */
  detach() {
    if (this.dragging) return;
    if (this.host?.isConnected) this.trackLine(); // last known position before it disappears
    this.host?.remove();
    this.updateJump();
  }

  /** Full teardown (protection off, conversation changed). */
  hide() {
    this.endDrag(false);
    this.stopJump();
    if (this.scrollRaf !== null) window.cancelAnimationFrame(this.scrollRaf);
    this.scrollRaf = null;
    this.host?.remove();
    this.overlayHost?.remove();
    this.overlayHost = null;
    this.jumpBtn = null;
    this.ghost = null;
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('scroll', this.onScroll, { capture: true });
    this.container = null;
    this.scrollParent = null;
    this.scrollFromLine = false;
    this.lineVisible = true;
    this.lineScrollTop = null;
  }

  private setContainer(container: HTMLElement) {
    if (this.container === container) return;
    this.container = container;
    this.scrollParent = null;
    this.scrollFromLine = false;
    this.lineScrollTop = null;
    this.ensureOverlay();
    window.addEventListener('resize', this.onResize, { passive: true });
    window.addEventListener('scroll', this.onScroll, { capture: true, passive: true });
  }

  /** Chat apps can create the scrollable wrapper late; look it up again until a real one is found. */
  private getScrollParent(): HTMLElement | null {
    const host = this.host;
    if (host?.isConnected) {
      // Only a scroller found from the line itself is trusted: the line sits between message rows, so its
      // nearest scrolling ancestor is the message list. Searching from the container can hit an outer page
      // wrapper that never moves when the chat scrolls.
      const sp = this.scrollParent;
      if (!this.scrollFromLine || !sp?.isConnected || !sp.contains(host) || sp.scrollHeight <= sp.clientHeight + 1) {
        const found = findScrollParent(host);
        if (found) {
          this.scrollParent = found;
          this.scrollFromLine = true;
        }
      }
    }
    // Line not rendered right now: keep using the message scroller found earlier.
    if (this.scrollFromLine && this.scrollParent?.isConnected) return this.scrollParent;
    return null;
  }

  /** On-screen area of the chat (the scroller's box, clipped to the window), used for edges and overlays. */
  private viewRect(): { top: number; bottom: number; left: number; width: number } | null {
    const sp = this.getScrollParent();
    const box = (sp ?? this.container)?.getBoundingClientRect();
    if (!box || box.width <= 0) return null;
    const top = Math.max(box.top, 0);
    const bottom = Math.min(box.bottom, window.innerHeight);
    return bottom > top ? { top, bottom, left: box.left, width: box.width } : null;
  }

  /** Measure the rendered line: is it on screen, which way is it, and which scroll position centres it. */
  private trackLine() {
    const host = this.host;
    const v = this.viewRect();
    if (!host?.isConnected || !v) {
      this.lineVisible = false;
      return;
    }
    const h = host.getBoundingClientRect();
    this.lineVisible = h.bottom > v.top && h.top < v.bottom;
    if (!this.lineVisible) this.direction = h.top < v.top ? 'up' : 'down';
    const sp = this.getScrollParent();
    if (sp) {
      const box = sp.getBoundingClientRect();
      this.lineScrollTop = sp.scrollTop + (h.top - box.top) - sp.clientHeight / 2 + h.height / 2;
    }
  }

  /** Direction of the line when it is not rendered, from the remembered scroll position. */
  private directionFromMemory(): 'up' | 'down' {
    const sp = this.getScrollParent();
    if (!sp || this.lineScrollTop === null) return this.direction;
    // A larger scrollTop always means further down the conversation (also in column-reverse lists).
    return sp.scrollTop > this.lineScrollTop ? 'up' : 'down';
  }

  private ensureHost(): HTMLDivElement {
    if (this.host) return this.host;
    const host = el('div', SCAN_LINE_HOST_CLASS);
    host.dataset.scamshieldScanLine = 'start';
    // The host lives in the chat app's DOM, where its CSS can style it: Zalo paints the first child of
    // .chat-content as a white card. Inline !important beats the page's rules.
    host.style.cssText = `display:block;width:100%;height:${LINE_HEIGHT_PX}px;flex:none;position:relative;z-index:1;${RESET_HOST_CSS}`;
    const root = host.attachShadow({ mode: 'closed' });
    const inner = el('div', 'inner');
    const label = el('span', 'label');
    label.title = 'Nhấn giữ và kéo để đổi vị trí bắt đầu';
    label.setAttribute('role', 'slider');
    label.setAttribute('aria-label', 'Vị trí bắt đầu kiểm tra. Nhấn giữ và kéo để đổi.');
    const grip = el('span', 'grip');
    for (let i = 0; i < 6; i++) grip.append(el('i'));
    const text = el('span');
    label.append(grip, text);
    inner.append(el('div', 'line'), label, el('div', 'line'));
    root.append(el('style', undefined, LINE_CSS), inner);
    this.bindDrag(label);
    this.host = host;
    this.inner = inner;
    this.labelText = text;
    return host;
  }

  private ensureOverlay() {
    if (this.overlayHost?.isConnected) return;
    const host = el('div', SCAN_LINE_HOST_CLASS);
    host.dataset.scamshieldScanLine = 'overlay';
    const root = host.attachShadow({ mode: 'closed' });
    const jump = el('button', 'jump');
    jump.type = 'button';
    jump.append(arrowUpIcon(), el('span', undefined, 'Về vạch xanh'));
    jump.addEventListener('click', (e) => {
      e.stopPropagation();
      this.jumpToLine();
    });
    const ghost = el('div', 'ghost');
    ghost.append(el('div', 'line'), el('span', 'label', 'Thả để kiểm tra từ đây'), el('div', 'line'));
    root.append(el('style', undefined, OVERLAY_CSS), jump, ghost);
    document.body.append(host);
    this.overlayHost = host;
    this.jumpBtn = jump;
    this.ghost = ghost;
  }

  private updateJump() {
    const btn = this.jumpBtn;
    const c = this.container;
    if (!btn) return;
    if (this.host?.isConnected) this.trackLine();
    else {
      this.lineVisible = false;
      this.direction = this.directionFromMemory();
    }
    const show = Boolean(c?.isConnected) && !this.lineVisible && !this.dragging;
    btn.style.display = show ? 'inline-flex' : 'none';
    if (!show) return;
    btn.classList.toggle('down', this.direction === 'down');
    const v = this.viewRect();
    if (!v) return;
    // Always at the top edge: the bottom centre is taken by the chat app's own "scroll to latest" button.
    btn.style.left = `${Math.round(v.left + v.width / 2)}px`;
    btn.style.top = `${Math.round(v.top + 12)}px`;
  }

  private stopJump() {
    window.clearTimeout(this.jumpTimer);
    this.jumpCleanup?.();
    this.jumpCleanup = null;
  }

  private jumpToLine() {
    this.stopJump();
    // The user taking over (wheel, touch, keys, click) ends the jump at once.
    const cancel = () => this.stopJump();
    const opts = { capture: true, passive: true } as const;
    const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
    for (const ev of events) window.addEventListener(ev, cancel, opts);
    this.jumpCleanup = () => { for (const ev of events) window.removeEventListener(ev, cancel, opts); };
    let tries = 0;
    let lastTop: number | null = null;
    const step = () => {
      if (this.host?.isConnected) {
        this.host.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return this.stopJump();
      }
      const sp = this.getScrollParent();
      if (!sp || ++tries > 40) return this.stopJump();
      if (lastTop !== null && Math.abs(sp.scrollTop - lastTop) < 1) return this.stopJump(); // reached an end
      lastTop = sp.scrollTop;
      const target = this.lineScrollTop;
      if (tries === 1 && target !== null) {
        // Go straight to where the line was; the app renders the start row again and the line re-attaches.
        sp.scrollTo({ top: target });
      } else {
        // Still not rendered (the list shifted while loading): keep moving a page towards it.
        const dir = this.directionFromMemory();
        sp.scrollBy({ top: (dir === 'up' ? -1 : 1) * sp.clientHeight * 0.85 });
      }
      this.jumpTimer = window.setTimeout(step, 350);
    };
    step();
  }

  private bindDrag(label: HTMLElement) {
    const stop = (e: Event) => e.stopPropagation();
    label.addEventListener('click', stop);
    label.addEventListener('mousedown', stop);
    label.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      this.trackPointer(label, e.pointerId, e.clientY);
    });
  }

  /**
   * Follow one press until it is released. Listeners sit on the window, not on the label: while the chat
   * scrolls (also our own edge auto-scroll), Messenger can re-render the list and remove or move the label,
   * and a removed node never receives the release. Missing it would leave the drag (and its auto-scroll up)
   * running forever.
   */
  private trackPointer(label: HTMLElement, pointerId: number, downY: number) {
    this.dragCleanup?.();
    label.setPointerCapture?.(pointerId);
    this.lastPointerAt = performance.now();
    const opts = { capture: true } as const;
    const done = (drop: boolean) => {
      cleanup();
      if (label.isConnected) label.releasePointerCapture?.(pointerId);
      this.endDrag(drop);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      this.lastPointerAt = performance.now();
      if (e.pointerType === 'mouse' && e.buttons === 0) return done(true); // the release was missed
      if (!this.dragging && Math.abs(e.clientY - downY) < DRAG_THRESHOLD_PX) return;
      if (!this.dragging) this.beginDrag();
      this.dragY = e.clientY;
      this.positionGhost();
    };
    const onUp = (e: PointerEvent) => { if (e.pointerId === pointerId) done(true); };
    const onCancel = (e: PointerEvent) => { if (e.pointerId === pointerId) done(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') done(false); };
    const onBlur = () => done(false);
    const onHidden = () => { if (document.hidden) done(false); };
    window.addEventListener('pointermove', onMove, opts);
    window.addEventListener('pointerup', onUp, opts);
    window.addEventListener('pointercancel', onCancel, opts);
    window.addEventListener('keydown', onKey, opts);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onHidden);
    const cleanup = () => {
      window.removeEventListener('pointermove', onMove, opts);
      window.removeEventListener('pointerup', onUp, opts);
      window.removeEventListener('pointercancel', onCancel, opts);
      window.removeEventListener('keydown', onKey, opts);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onHidden);
      if (this.dragCleanup === cleanup) this.dragCleanup = null;
    };
    this.dragCleanup = cleanup;
  }

  private beginDrag() {
    this.dragging = true;
    this.inner?.classList.add('dragging');
    if (this.ghost) this.ghost.style.display = 'flex';
    this.updateJump();
    const tick = () => {
      this.dragRaf = window.requestAnimationFrame(tick);
      if (performance.now() - this.lastPointerAt > DRAG_IDLE_STOP_MS) {
        this.dragCleanup?.(); // no pointer news for long: the release happened somewhere we could not see
        this.endDrag(false);
        return;
      }
      const v = this.viewRect();
      const sp = this.getScrollParent();
      if (!v || !sp) return;
      // Auto-scroll when holding near (or past) the top/bottom edge so the line can be dragged past one screen.
      const { top, bottom } = v;
      let speed = 0;
      if (this.dragY < top + EDGE_SCROLL_ZONE_PX) speed = -((top + EDGE_SCROLL_ZONE_PX - this.dragY) / EDGE_SCROLL_ZONE_PX);
      else if (this.dragY > bottom - EDGE_SCROLL_ZONE_PX) speed = (this.dragY - (bottom - EDGE_SCROLL_ZONE_PX)) / EDGE_SCROLL_ZONE_PX;
      if (speed) {
        sp.scrollBy({ top: Math.max(-1, Math.min(1, speed)) * EDGE_SCROLL_MAX_SPEED, behavior: 'instant' as ScrollBehavior });
      }
    };
    this.dragRaf = window.requestAnimationFrame(tick);
  }

  private positionGhost() {
    const g = this.ghost;
    const v = this.viewRect();
    if (!g || !v) return;
    const y = Math.max(v.top + 8, Math.min(v.bottom - 8, this.dragY));
    g.style.left = `${Math.round(v.left)}px`;
    g.style.width = `${Math.round(v.width)}px`;
    g.style.top = `${Math.round(y)}px`;
  }

  private endDrag(drop: boolean) {
    this.dragCleanup?.();
    if (!this.dragging) return;
    this.dragging = false;
    if (this.dragRaf !== null) window.cancelAnimationFrame(this.dragRaf);
    this.dragRaf = null;
    this.inner?.classList.remove('dragging');
    if (this.ghost) this.ghost.style.display = 'none';
    if (drop) this.callbacks.onDrop(this.dragY);
    this.updateJump();
  }
}
