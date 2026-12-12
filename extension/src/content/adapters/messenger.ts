import { buildMessage, cleanText, collect, collectImages, isLargeElement } from './utils';
import type { PlatformAdapter } from './types';

// VERIFY: kiểm tra trên messenger.com và facebook.com/messages (gồm E2EE) — ngày: 12/12/2026
// Không dùng class (bị mã hoá). Dựa vào role/aria/dir.
const SELECTORS = {
  main: '[role="main"]',
  grid: '[role="grid"]',
  message: '[role="row"]',
  fallbackBubble: 'div[dir="auto"]',
  text: 'div[dir="auto"], span[dir="auto"]',
  image: 'img',
  composer: '[role="textbox"], [contenteditable="true"], [role="navigation"], [role="complementary"]',
  outgoingLabels: ['Bạn đã gửi', 'You sent'],
  outgoingPrefixes: ['Bạn đã gửi', 'You sent', 'Bạn đã trả lời', 'You replied', 'Bạn đã chuyển tiếp', 'You forwarded'],
  heading: 'h4, h5, [role="heading"]',
  navigation: '[role="navigation"]',
};

function hasMessageContent(el: Element): boolean {
  return Boolean(
    el.querySelector(SELECTORS.message) ||
      el.querySelector(SELECTORS.fallbackBubble) ||
      [...el.querySelectorAll(SELECTORS.image)].some((img) => !img.closest(SELECTORS.composer) && isLargeElement(img)),
  );
}

function container(): HTMLElement | null {
  const mains = [...document.querySelectorAll<HTMLElement>(SELECTORS.main)];
  for (let m = mains.length - 1; m >= 0; m--) {
    const main = mains[m]!;
    const grids = [...main.querySelectorAll<HTMLElement>(SELECTORS.grid)];
    for (let i = grids.length - 1; i >= 0; i--) {
      const g = grids[i]!;
      if (hasMessageContent(g)) return g;
    }
    if (grids.length) return grids.at(-1)!;
    if (hasMessageContent(main)) return main;
  }
  const allGrids = [...document.querySelectorAll<HTMLElement>(SELECTORS.grid)].filter(
    (g) => !g.closest(SELECTORS.navigation),
  );
  for (let i = allGrids.length - 1; i >= 0; i--) {
    const g = allGrids[i]!;
    if (hasMessageContent(g)) return g;
  }
  return mains.at(-1) ?? allGrids.at(-1) ?? null;
}

/** Exact hidden labels Messenger puts on outgoing rows (screen-reader text). */
function isOutgoingLabel(text: string): boolean {
  const t = text.trim();
  return SELECTORS.outgoingLabels.some((l) => t === l);
}

/** Prefixes only trusted inside aria-label / headings, never in message text ("Bạn đã gửi tiền chưa?"). */
function hasOutgoingPrefix(text: string): boolean {
  const t = text.trim();
  return SELECTORS.outgoingPrefixes.some((p) => t === p || t.startsWith(`${p} `));
}

function visibleRect(el: Element): DOMRect | null {
  let rect: DOMRect | null = null;
  if (el.firstChild && typeof document.createRange === 'function') {
    // Glyph box of the text itself; block wrappers can be full-width and would skew the position.
    const range = document.createRange();
    range.selectNodeContents(el);
    rect = typeof range.getBoundingClientRect === 'function' ? range.getBoundingClientRect() : null;
  }
  if (!rect || rect.width <= 1) rect = el.getBoundingClientRect();
  return rect.width > 1 && rect.height > 1 ? rect : null;
}

/**
 * Own messages are never collected, so this errs on the side of "outgoing" only when a signal says so.
 * Outgoing = row labelled "Bạn đã gửi" / "You sent", or the visible bubble sits on the right half of the chat.
 * Hidden labels are skipped when measuring: they sit at the left edge and made own messages look incoming.
 */
function isOutgoing(row: HTMLElement): boolean {
  if (hasOutgoingPrefix(row.getAttribute('aria-label') ?? '')) return true;
  if ([...row.querySelectorAll(SELECTORS.heading)].some((n) => hasOutgoingPrefix(n.textContent ?? ''))) return true;

  const textNodes = (row.matches(SELECTORS.text) ? [row] : [...row.querySelectorAll<HTMLElement>(SELECTORS.text)])
    .filter((n) => !n.closest(SELECTORS.composer) && !n.querySelector(SELECTORS.text));
  if (textNodes.some((n) => isOutgoingLabel(n.textContent ?? ''))) return true;

  const ref =
    row.closest<HTMLElement>(SELECTORS.grid) ?? row.closest<HTMLElement>(SELECTORS.main) ?? row.parentElement ?? row;
  const r = ref.getBoundingClientRect();

  const candidates: Element[] = [
    ...textNodes.filter((n) => (n.textContent ?? '').trim() && !n.closest(SELECTORS.heading)),
    ...(row.matches(SELECTORS.image) ? [row] : [...row.querySelectorAll(SELECTORS.image)]).filter(isLargeElement),
  ];
  for (const el of r.width > 0 ? candidates : []) {
    const b = visibleRect(el);
    if (!b) continue; // visually hidden (sr-only) text
    return (b.left + b.right) / 2 > r.left + r.width * 0.5;
  }
  // No measurable bubble (e.g. not laid out yet): fall back to the bubble colour.
  return candidates.some((el) => bubbleColourLooksOutgoing(el, row));
}

/** Outgoing bubbles use the theme colour or gradient; incoming ones are neutral grey. */
function bubbleColourLooksOutgoing(from: Element, row: HTMLElement): boolean {
  for (let cur: Element | null = from; cur; cur = cur === row ? null : cur.parentElement) {
    const cs = getComputedStyle(cur);
    if (cs.backgroundImage && cs.backgroundImage.includes('gradient')) return true;
    const m = /rgba?\(([^)]+)\)/.exec(cs.backgroundColor);
    if (!m) continue;
    const [r = 0, g = 0, b = 0, a = 1] = m[1]!.split(/[\s,/]+/).filter(Boolean).map(Number);
    if (a < 0.5) continue;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    return max > 0 && (max - min) / max > 0.35;
  }
  return false;
}

function extractBubbleText(row: HTMLElement): string {
  const candidates = row.matches(SELECTORS.text)
    ? [row]
    : [...row.querySelectorAll<HTMLElement>(SELECTORS.text)];
  const parts: string[] = [];
  for (const n of candidates) {
    if (n.closest(SELECTORS.composer)) continue;
    if (n.querySelector(SELECTORS.text)) continue;
    if (n.closest(SELECTORS.heading)) continue;
    const t = cleanText(n);
    if (!t.trim()) continue;
    if (candidates.length > 1 && isOutgoingLabel(t)) continue;
    parts.push(t);
  }
  return parts.join('\n');
}

function sortInDomOrder(els: HTMLElement[]): HTMLElement[] {
  return [...new Set(els)].sort((a, b) => {
    if (a === b) return 0;
    const pos = a.compareDocumentPosition(b);
    if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
    if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    return 0;
  });
}

function createMessengerAdapter(platform: 'messenger', matches: PlatformAdapter['matches']): PlatformAdapter {
  return {
    platform,
    matches,
    getMessageContainer: container,
    getConversationKey() {
      const path = window.location.pathname.replace(/\/+$/, '');
      if (/\/t\/[^/]+/.test(path)) return path;
      const heading = document.querySelector('[role="main"] h1, [role="main"] h2')?.textContent?.trim();
      return heading ? `${path}|${heading}` : path || null;
    },
    findMessageElements(root) {
      const rows = collect(root, SELECTORS.message);
      const largeImgs = collect(root, SELECTORS.image).filter(
        (img) => !img.closest(SELECTORS.composer) && isLargeElement(img),
      );
      if (rows.length) {
        // Nếu có ảnh lớn nằm ngoài mọi [role="row"] (một số layout E2EE), vẫn gộp vào theo đúng thứ tự DOM
        const orphanImgs = largeImgs.filter((img) => !rows.some((r) => r.contains(img)));
        return orphanImgs.length ? sortInDomOrder([...rows, ...orphanImgs]) : rows;
      }
      // Fallback cho giao diện E2EE khi bong bóng tin không nằm trong [role="row"]
      const textBubbles = collect(root, SELECTORS.fallbackBubble).filter(
        (el) => !el.closest(SELECTORS.message) && !el.closest(SELECTORS.composer) && !el.querySelector(SELECTORS.fallbackBubble),
      );
      const imgBubbles = largeImgs.filter((img) => !img.closest(SELECTORS.message) && !textBubbles.some((tb) => tb.contains(img)));
      return sortInDomOrder([...textBubbles, ...imgBubbles]);
    },
    parse(row) {
      const text = extractBubbleText(row);
      const images = collectImages(row, SELECTORS.image, SELECTORS.composer);
      return buildMessage(platform, row, null, text, !isOutgoing(row), images);
    },
  };
}

const isHost = (loc: Location, host: string) => loc.hostname === host || loc.hostname.endsWith(`.${host}`);

export const messengerAdapter = createMessengerAdapter(
  'messenger',
  (loc) => isHost(loc, 'messenger.com') || (isHost(loc, 'facebook.com') && loc.pathname.startsWith('/messages')),
);
