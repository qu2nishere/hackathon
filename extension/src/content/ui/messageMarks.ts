import { INITIAL_SCAN_LIMIT, MAX_IMAGES, MAX_TEXT_LENGTH } from '@/lib/constants';
import { RESET_HOST_CSS, SCAN_LINE_HOST_CLASS } from './scanStartLine';

/** Why a message cannot be ticked: image limit, message limit (custom mode) or outside the 10 messages under the
 * green line ('window', latest mode). */
export type MarkLimit = false | 'images' | 'messages' | 'window' | 'too-long' | 'chars';

const SIZE_PX = 20;
// White halo (2px) + subtle shadow clearance so neither overflow:hidden nor the next message row slices the circle.
const HALO_PX = 3;
// Slight horizontal overhang past the bubble corner while keeping clear of Messenger's hover toolbar.
const OUT_X_PX = 10;
// Text without a bubble (Discord): the circle sits after the last word, never on it.
const TEXT_GAP_PX = 6;

const CSS = `
:host { all: initial; }
.mark {
  width: ${SIZE_PX}px;
  height: ${SIZE_PX}px;
  padding: 0;
  margin: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  border: 1.75px solid #94a3b8;
  background: rgba(255, 255, 255, 0.94);
  color: transparent;
  cursor: pointer;
  box-sizing: border-box;
  box-shadow: 0 0 0 2px #ffffff, 0 1px 4px rgba(18, 41, 29, 0.2);
  transition: background-color 80ms ease, border-color 80ms ease, transform 80ms ease;
}
.mark:hover:not([data-limited]) { border-color: #64748b; transform: scale(1.06); }
.mark:active:not([data-limited]) { transform: scale(0.92); }
.mark:focus { outline: none; }
.mark:focus-visible { outline: 2px solid #15803d; outline-offset: 2px; }
.mark[aria-checked="true"] { border-color: #16a34a; background: #16a34a; color: #ffffff; }
.mark[aria-checked="true"]:hover:not([data-limited]) { border-color: #15803d; background: #15803d; }
.mark[data-limited] { border-style: dashed; border-color: #cbd5e1; background: rgba(248, 250, 252, 0.94); cursor: not-allowed; }
/* Over the character limit: red dashed ring with "!" so the reason is visible at a glance. */
.mark[data-limit="too-long"], .mark[data-limit="chars"] { position: relative; border-color: #f43f5e; background: #fff1f2; }
.mark[data-limit="too-long"]::after, .mark[data-limit="chars"]::after {
  content: "!"; position: absolute; inset: 0; display: grid; place-items: center;
  font: 800 12px/1 system-ui, sans-serif; color: #e11d48;
}
.mark svg { width: 12px; height: 12px; }
`;

function tickIcon(): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', 'M5 12.5l4.5 4.5L19 7.5');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '3');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

interface Mark {
  host: HTMLSpanElement;
  button: HTMLButtonElement;
  id: string;
  row: HTMLElement;
  prevPosition: string | null;
}

/** Box of the last line of a text range (a wrapped message ends on its last line, not the widest one). */
function lastLineBox(range: Range): DOMRect | null {
  if (typeof range.getClientRects !== 'function') return null;
  const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
  return rects.length ? rects.reduce((a, b) => (b.bottom > a.bottom || (b.bottom === a.bottom && b.right > a.right) ? b : a)) : null;
}

function hasBackground(el: Element): boolean {
  const cs = getComputedStyle(el);
  if (cs.backgroundImage && cs.backgroundImage !== 'none') return true;
  const m = /rgba?\(([^)]+)\)/.exec(cs.backgroundColor);
  if (!m) return false;
  const alpha = m[1]!.split(/[\s,/]+/).filter(Boolean)[3];
  return alpha === undefined || Number.parseFloat(alpha) > 0.05;
}

/**
 * Bottom-right corner of the last (bottom-most) bubble inside `msgEl`, relative to `row`: the coloured bubble
 * around each piece of text, and each large image. Hover toolbars (icons, no text) and hidden text are ignored.
 */
function bubbleCorner(
  msgEl: HTMLElement,
  row: HTMLElement,
): { right: number; bottom: number; mid: number; bare: boolean; rowWidth: number; rowHeight: number } | null {
  const rowBox = row.getBoundingClientRect();
  const rowWidth = rowBox.width || Number.POSITIVE_INFINITY;
  let corner: { right: number; bottom: number; mid: number; bare: boolean } | null = null;
  // `bare`: plain text with no bubble around it, so there is no corner to overhang.
  const take = (r: DOMRect, bare = false) => {
    if (r.width < 4 || r.height < 4) return;
    const bottom = r.bottom - rowBox.top;
    const mid = (r.top + r.bottom) / 2 - rowBox.top;
    if (!corner || bottom > corner.bottom) corner = { right: r.right - rowBox.left, bottom, mid, bare };
  };
  const walker = document.createTreeWalker(msgEl, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim() || !node.parentElement) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const textBox = typeof range.getBoundingClientRect === 'function' ? range.getBoundingClientRect() : null;
    if (!textBox || textBox.width < 4) continue; // visually hidden label
    let bubble: Element | null = null;
    for (let cur: Element | null = node.parentElement; cur && cur !== row; cur = cur.parentElement) {
      // Wide opaque wrappers are row masks (Messenger paints rows white over its gradient), not the bubble.
      if (cur.getBoundingClientRect().width >= rowWidth * 0.9) break;
      if (hasBackground(cur)) {
        bubble = cur;
        break;
      }
    }
    take(bubble ? bubble.getBoundingClientRect() : lastLineBox(range) ?? textBox, !bubble);
  }
  // Images: the message element itself may be the <img> (photos outside role="row"), or a background image.
  const media = [
    ...(msgEl.matches('img, [role="img"], [style*="background-image"]') ? [msgEl] : []),
    ...msgEl.querySelectorAll('img, [role="img"], [style*="background-image"]'),
  ];
  for (const el of media) {
    const r = el.getBoundingClientRect();
    if (r.width >= 80 && r.height >= 80) take(r);
  }
  const found = corner as { right: number; bottom: number; mid: number; bare: boolean } | null;
  return found ? { ...found, rowWidth: rowBox.width, rowHeight: rowBox.height } : null;
}

function applyState(button: HTMLButtonElement, checked: boolean, limit: MarkLimit) {
  const limited = Boolean(limit);
  button.setAttribute('aria-checked', String(checked && !limited));
  button.toggleAttribute('data-limited', limited);
  if (limit) button.setAttribute('data-limit', limit);
  else button.removeAttribute('data-limit');
  button.setAttribute('aria-disabled', String(limited));
  const label = limit === 'window'
    ? `Chỉ ${INITIAL_SCAN_LIMIT} tin ngay dưới vạch xanh được kiểm tra. Kéo vạch xanh xuống gần tin này để chọn nó.`
    : limit === 'messages'
    ? `Đã chọn đủ ${INITIAL_SCAN_LIMIT} tin nhắn. Hãy bỏ chọn một tin khác rồi bấm vào đây.`
    : limit === 'too-long'
    ? `Tin này dài hơn ${MAX_TEXT_LENGTH} ký tự nên không được đưa vào kiểm tra.`
    : limit === 'chars'
    ? `Thêm tin này sẽ vượt ${MAX_TEXT_LENGTH} ký tự. Hãy bỏ chọn một tin khác rồi bấm vào đây.`
    : limit === 'images'
      ? `Đã chọn đủ ${MAX_IMAGES} ảnh. Hãy bỏ chọn một ảnh khác rồi bấm vào đây để chọn ảnh này.`
      : checked
        ? 'Đã chọn tin này để kiểm tra. Bấm để bỏ chọn.'
        : 'Chưa chọn tin này. Bấm để chọn kiểm tra.';
  button.title = label;
  button.setAttribute('aria-label', label);
}

/**
 * Green tick badge on the bottom-right corner of each collected message bubble. Checked = the message goes to the
 * Side Panel; unchecked = left out. Lives inside the row (absolutely positioned) so it scrolls with the chat.
 */
export class MessageMarks {
  private byRow = new Map<HTMLElement, Mark>();

  constructor(private readonly onToggle: (id: string) => void) {}

  /** Add or update the mark for a row; `msgEl` is the message element whose bubble the circle sits next to. */
  /** `limit`: left out because the message or image limit is reached. */
  ensure(row: HTMLElement, id: string, checked: boolean, msgEl: HTMLElement = row, limit: MarkLimit = false) {
    let mark = this.byRow.get(row);
    if (mark && !mark.host.isConnected) {
      this.remove(row);
      mark = undefined;
    }
    if (!mark) mark = this.create(row, id);
    mark.id = id;
    const corner = bubbleCorner(msgEl, row);
    if (corner) {
      const rawLeft = corner.bare ? corner.right + TEXT_GAP_PX : corner.right + OUT_X_PX - SIZE_PX;
      const maxLeft = corner.rowWidth > 0 ? Math.max(0, corner.rowWidth - SIZE_PX - HALO_PX) : Number.POSITIVE_INFINITY;
      const left = Math.max(0, Math.min(rawLeft, maxLeft));
      // Keep the circle + white halo strictly inside the row's vertical bounds so adjacent rows never slice its bottom.
      // Plain text: level with its last line, so the circle neither covers the name above nor the next row.
      const rawTop = corner.bare ? corner.mid - SIZE_PX / 2 : corner.bottom - SIZE_PX - HALO_PX;
      const maxTop = corner.rowHeight > 0 ? Math.max(0, corner.rowHeight - SIZE_PX - HALO_PX) : Number.POSITIVE_INFINITY;
      const top = Math.max(0, Math.min(rawTop, maxTop));
      mark.host.style.left = `${Math.round(left)}px`;
      mark.host.style.top = `${Math.round(top)}px`;
      mark.host.style.right = '';
      mark.host.style.bottom = '';
    } else {
      // Not measurable yet (not laid out): park it at the right edge, vertically centred.
      mark.host.style.left = '';
      mark.host.style.right = '14px';
      mark.host.style.top = `calc(50% - ${SIZE_PX / 2}px)`;
      mark.host.style.bottom = '';
    }
    applyState(mark.button, checked, limit);
  }

  /** Fast synchronous state refresh (checked / limited) without re-measuring DOM geometry. */
  syncStates(isChecked: (id: string) => boolean, getLimit: (id: string) => MarkLimit) {
    for (const mark of this.byRow.values()) {
      applyState(mark.button, isChecked(mark.id), getLimit(mark.id));
    }
  }

  /** Remove marks of rows not in `keep` (rows above the line, re-rendered rows, own messages). */
  retain(keep: Set<HTMLElement>) {
    for (const row of [...this.byRow.keys()]) if (!keep.has(row)) this.remove(row);
  }

  clear() {
    for (const row of [...this.byRow.keys()]) this.remove(row);
  }

  private remove(row: HTMLElement) {
    const mark = this.byRow.get(row);
    if (!mark) return;
    mark.host.remove();
    if (mark.prevPosition !== null) row.style.position = mark.prevPosition;
    this.byRow.delete(row);
  }

  private create(row: HTMLElement, id: string): Mark {
    let prevPosition: string | null = null;
    if (getComputedStyle(row).position === 'static') {
      prevPosition = row.style.position;
      row.style.position = 'relative';
    }
    const host = document.createElement('span');
    host.className = SCAN_LINE_HOST_CLASS;
    host.dataset.scamshieldMark = '';
    host.style.cssText =
      `${RESET_HOST_CSS}position:absolute;width:${SIZE_PX}px;height:${SIZE_PX}px;display:block;z-index:2;pointer-events:none;`;
    const root = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = CSS;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mark';
    button.setAttribute('role', 'checkbox');
    button.style.pointerEvents = 'auto';
    button.append(tickIcon());
    const mark: Mark = { host, button, id, row, prevPosition };
    // Prevent mouse focus on pointer press so clicking never leaves a sticky focus ring,
    // while keyboard Tab navigation still receives :focus-visible styling.
    button.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    button.addEventListener('pointerdown', (e) => e.stopPropagation());
    button.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.detail > 0) button.blur();
      this.onToggle(mark.id);
    });
    root.append(style, button);
    row.append(host);
    this.byRow.set(row, mark);
    return mark;
  }
}
