import { buildMessage, collect, collectImages } from './utils';
import type { PlatformAdapter } from './types';

// VERIFY: kiểm tra trên messenger.com và facebook.com/messages (gồm E2EE) — ngày: 12/12/2026
// Không dùng class (bị mã hoá). Dựa vào role/aria/dir.
const SELECTORS = {
  main: '[role="main"]',
  grid: '[role="grid"]',
  message: '[role="row"]',
  fallbackBubble: 'div[dir="auto"]',
  text: 'div[dir="auto"], span[dir="auto"]',
  image: 'img[src*="fbcdn.net"], img[src*="fbsbx.com"], img[src^="blob:"], img[src^="data:image/"]',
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

function container(): HTMLElement | null {
  const mains = [...document.querySelectorAll<HTMLElement>(SELECTORS.main)];
  for (let m = mains.length - 1; m >= 0; m--) {
    const main = mains[m]!;
    const grids = [...main.querySelectorAll<HTMLElement>(SELECTORS.grid)];
    for (let i = grids.length - 1; i >= 0; i--) {
      const g = grids[i]!;
      if (g.querySelector(SELECTORS.message) || g.querySelector(SELECTORS.fallbackBubble)) return g;
    }
    if (grids.length) return grids.at(-1)!;
    if (main.querySelector(SELECTORS.message) || main.querySelector(SELECTORS.fallbackBubble)) return main;
  }
  const allGrids = [...document.querySelectorAll<HTMLElement>(SELECTORS.grid)].filter(
    (g) => !g.closest('[role="navigation"]'),
  );
  for (let i = allGrids.length - 1; i >= 0; i--) {
    const g = allGrids[i]!;
    if (g.querySelector(SELECTORS.message) || g.querySelector(SELECTORS.fallbackBubble)) return g;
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
  const bubble = row.matches(SELECTORS.text) ? row : row.querySelector<HTMLElement>(SELECTORS.text);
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
    if (rows.length) return rows;
    // Fallback cho giao diện E2EE khi bong bóng tin không nằm trong [role="row"]
    return collect(root, SELECTORS.fallbackBubble).filter(
      (el) => !el.closest(SELECTORS.composer) && !el.querySelector(SELECTORS.fallbackBubble),
    );
  },
  parse(row) {
    const text = extractBubbleText(row);
    const images = collectImages(row, SELECTORS.image);
    return buildMessage('messenger', row, null, text, !isOutgoing(row), images);
  },
  getBadgeAnchor: (row) =>
    (row.matches(SELECTORS.text) ? row.parentElement : row.querySelector<HTMLElement>(SELECTORS.text)?.parentElement) ??
    row,
};
