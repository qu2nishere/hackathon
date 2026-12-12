import { MAX_IMAGES } from '@/lib/constants';
import { RESET_HOST_CSS, SCAN_LINE_HOST_CLASS } from './scanStartLine';

const SIZE_PX = 22;
// The badge overlaps the bubble's bottom-right corner: this much of it sticks out to the right / below.
// Messenger's hover buttons (react, reply, share) sit at the vertical middle, so the corner stays clear of them.
const OUT_X_PX = 8;
const OUT_Y_PX = 4;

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
  border: 2px solid #16a34a;
  background: #ffffff;
  color: transparent;
  cursor: pointer;
  box-sizing: border-box;
  box-shadow: 0 0 0 2px #ffffff, 0 1px 5px rgba(20, 51, 33, 0.28);
  transition: background 120ms ease, transform 120ms ease;
}
.mark:hover { transform: scale(1.08); }
.mark:focus-visible { outline: 2px solid #86efac; outline-offset: 2px; }
.mark[aria-checked="true"] { background: #16a34a; color: #ffffff; }
.mark[data-limited] { border-style: dashed; border-color: #94a3b8; cursor: not-allowed; }
.mark svg { width: 13px; height: 13px; }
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
function bubbleCorner(msgEl: HTMLElement, row: HTMLElement): { right: number; bottom: number } | null {
  const rowBox = row.getBoundingClientRect();
  const rowWidth = rowBox.width || Number.POSITIVE_INFINITY;
  let corner: { right: number; bottom: number } | null = null;
  const take = (r: DOMRect) => {
    if (r.width < 4 || r.height < 4) return;
    const bottom = r.bottom - rowBox.top;
    if (!corner || bottom > corner.bottom) corner = { right: r.right - rowBox.left, bottom };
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
    take(bubble ? bubble.getBoundingClientRect() : textBox);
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
  return corner;
}

/**
 * Green tick badge on the bottom-right corner of each collected message bubble. Checked = the message goes to the
 * Side Panel; unchecked = left out. Lives inside the row (absolutely positioned) so it scrolls with the chat.
 */
export class MessageMarks {
  private byRow = new Map<HTMLElement, Mark>();

  constructor(private readonly onToggle: (id: string) => void) {}

  /** Add or update the mark for a row; `msgEl` is the message element whose bubble the circle sits next to. */
  /** `limited`: left out because the image limit is reached (only the images nearest the line are sent). */
  ensure(row: HTMLElement, id: string, checked: boolean, msgEl: HTMLElement = row, limited = false) {
    let mark = this.byRow.get(row);
    if (mark && !mark.host.isConnected) {
      this.remove(row);
      mark = undefined;
    }
    if (!mark) mark = this.create(row, id);
    mark.id = id;
    const corner = bubbleCorner(msgEl, row);
    if (corner) {
      mark.host.style.left = `${Math.round(corner.right + OUT_X_PX - SIZE_PX)}px`;
      mark.host.style.top = `${Math.round(corner.bottom + OUT_Y_PX - SIZE_PX)}px`;
      mark.host.style.right = '';
      mark.host.style.bottom = '';
    } else {
      // Not measurable yet (not laid out): park it at the right edge, vertically centred.
      mark.host.style.left = '';
      mark.host.style.right = '14px';
      mark.host.style.top = `calc(50% - ${SIZE_PX / 2}px)`;
      mark.host.style.bottom = '';
    }
    mark.button.setAttribute('aria-checked', String(checked && !limited));
    mark.button.toggleAttribute('data-limited', limited);
    mark.button.setAttribute('aria-disabled', String(limited));
    const label = limited
      ? `Đã chọn đủ ${MAX_IMAGES} ảnh. Bỏ chọn một ảnh khác rồi bấm vào đây để gửi ảnh này.`
      : checked ? 'Đang gửi tin này lên kiểm tra. Bấm để bỏ.' : 'Không gửi tin này. Bấm để chọn lại.';
    mark.button.title = label;
    mark.button.setAttribute('aria-label', label);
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
    const stop = (e: Event) => e.stopPropagation();
    button.addEventListener('mousedown', stop);
    button.addEventListener('pointerdown', stop);
    button.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.onToggle(mark.id);
    });
    root.append(style, button);
    row.append(host);
    this.byRow.set(row, mark);
    return mark;
  }
}
