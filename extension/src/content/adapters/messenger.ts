import { buildMessage, collect, collectImages } from './utils';
import type { PlatformAdapter } from './types';

// VERIFY: kiểm tra trên messenger.com và facebook.com/messages — ngày: ____ — người: ____
// Không dùng class (bị mã hoá). Dựa vào role/aria/dir.
const SELECTORS = {
  container: '[role="main"] [role="grid"], [role="main"]',
  message: '[role="row"]',
  text: 'div[dir="auto"]',
  image: 'img[src*="fbcdn.net"]',
  outgoingLabels: ['Bạn đã gửi', 'You sent'],
};

function container(): HTMLElement | null {
  return document.querySelector<HTMLElement>(SELECTORS.container);
}

/** Bong bóng tin đi nằm lệch phải trong vùng chat. */
function isOutgoing(row: HTMLElement): boolean {
  const label = row.getAttribute('aria-label') ?? row.textContent ?? '';
  if (SELECTORS.outgoingLabels.some((l) => label.includes(l))) return true;
  const bubble = row.querySelector<HTMLElement>(SELECTORS.text);
  const c = container();
  if (!bubble || !c) return false;
  const b = bubble.getBoundingClientRect();
  const r = c.getBoundingClientRect();
  return r.width > 0 && b.left > r.left + r.width * 0.45;
}

export const messengerAdapter: PlatformAdapter = {
  platform: 'messenger',
  matches: (loc) =>
    loc.hostname === 'www.messenger.com' ||
    (loc.hostname === 'www.facebook.com' && loc.pathname.startsWith('/messages')),
  getMessageContainer: container,
  findMessageElements: (root) => collect(root, SELECTORS.message),
  parse(row) {
    const parts = [...row.querySelectorAll<HTMLElement>(SELECTORS.text)].map((n) => n.textContent?.trim() ?? '');
    const text = [...new Set(parts.filter(Boolean))].join('\n');
    return buildMessage('messenger', row, null, text, !isOutgoing(row), collectImages(row, SELECTORS.image));
  },
  getBadgeAnchor: (row) => row.querySelector<HTMLElement>(SELECTORS.text)?.parentElement ?? row,
};
