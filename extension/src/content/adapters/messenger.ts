import { buildMessage, collect, collectImages, isLargeElement } from './utils';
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
  ignoredTexts: new Set([
    'bạn đã gửi',
    'you sent',
    'đã gửi',
    'đã xem',
    'sent',
    'seen',
    'enter',
    'tin nhắn',
    'message',
  ]),
};

function hasMessageContent(el: Element): boolean {
  return Boolean(
    el.querySelector(SELECTORS.message) ||
      el.querySelector(SELECTORS.fallbackBubble) ||
      [...el.querySelectorAll('img')].some((img) => !img.closest(SELECTORS.composer) && isLargeElement(img)),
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
    (g) => !g.closest('[role="navigation"]'),
  );
  for (let i = allGrids.length - 1; i >= 0; i--) {
    const g = allGrids[i]!;
    if (hasMessageContent(g)) return g;
  }
  return mains.at(-1) ?? allGrids.at(-1) ?? null;
}

/** Bong bóng tin đi nằm lệch phải trong vùng chat hoặc có nhãn "Bạn đã gửi" / "You sent". */
function isOutgoing(row: HTMLElement): boolean {
  const aria = row.getAttribute('aria-label') ?? '';
  if (SELECTORS.outgoingLabels.some((l) => aria.includes(l))) return true;
  const headings = [...row.querySelectorAll('h4, h5, span')];
  if (headings.some((n) => SELECTORS.outgoingLabels.some((l) => (n.textContent ?? '').trim() === l))) {
    return true;
  }
  const textBubble = row.matches(SELECTORS.text) ? row : row.querySelector<HTMLElement>(SELECTORS.text);
  const imgBubble =
    (row.matches('img') && isLargeElement(row) ? row : null) ??
    [...row.querySelectorAll<HTMLElement>('img')].find((img) => isLargeElement(img)) ??
    null;
  const bubble = textBubble ?? imgBubble;
  const c = container();
  if (!bubble || !c) return false;
  const b = bubble.getBoundingClientRect();
  const r = c.getBoundingClientRect();
  if (r.width <= 0 || b.width <= 0) return false;
  const center = (b.left + b.right) / 2;
  return center > r.left + r.width * 0.58;
}

function extractBubbleText(row: HTMLElement): string {
  const candidates = row.matches(SELECTORS.text)
    ? [row]
    : [...row.querySelectorAll<HTMLElement>(SELECTORS.text)];
  const parts: string[] = [];
  for (const n of candidates) {
    if (n.closest(SELECTORS.composer)) continue;
    if (n.querySelector(SELECTORS.text)) continue;
    const t = n.textContent?.trim() ?? '';
    if (!t || SELECTORS.ignoredTexts.has(t.toLowerCase())) continue;
    parts.push(t);
  }
  return [...new Set(parts)].join('\n');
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

export const messengerAdapter: PlatformAdapter = {
  platform: 'messenger',
  matches: (loc) =>
    loc.hostname === 'messenger.com' ||
    loc.hostname.endsWith('.messenger.com') ||
    ((loc.hostname === 'facebook.com' || loc.hostname.endsWith('.facebook.com')) &&
      loc.pathname.startsWith('/messages')),
  getMessageContainer: container,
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
      (el) => !el.closest(SELECTORS.composer) && !el.querySelector(SELECTORS.fallbackBubble),
    );
    const imgBubbles = largeImgs.filter((img) => !textBubbles.some((tb) => tb.contains(img)));
    return sortInDomOrder([...textBubbles, ...imgBubbles]);
  },
  parse(row) {
    const text = extractBubbleText(row);
    const images = collectImages(row, SELECTORS.image, SELECTORS.composer);
    return buildMessage('messenger', row, null, text, !isOutgoing(row), images);
  },
  getBadgeAnchor: (row) =>
    (row.matches(SELECTORS.text) ? row.parentElement : row.querySelector<HTMLElement>(SELECTORS.text)?.parentElement) ??
    (row.matches('img') ? row.parentElement : row.querySelector<HTMLElement>('img')?.parentElement) ??
    row,
};
