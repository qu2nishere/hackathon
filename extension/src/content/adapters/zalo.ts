import { buildMessage, cleanText, collect, collectImages } from './utils';
import type { PlatformAdapter } from './types';

// VERIFY: TOÀN BỘ selector dưới đây là GIẢ ĐỊNH. Mở chat.zalo.me, DevTools → chọn bong bóng tin,
// ghi fixture vào tests/fixtures/zalo.html rồi sửa lại. Ngày: ____ — người: ____
const SELECTORS = {
  container: '#messageViewScroll, [id*="messageView"]',
  message: '[data-component="message-content-view"], .chat-message',
  text: '[data-component="text-container"], .text',
  outgoingAncestor: '.me, [class*="--me"]',
  image: 'img[src^="blob:"], img[src*="zdn.vn"]',
  idAttrs: ['data-id', 'data-qid', 'id'],
};

export const zaloAdapter: PlatformAdapter = {
  platform: 'zalo',
  matches: (loc) => loc.hostname === 'chat.zalo.me',
  getMessageContainer: () => document.querySelector<HTMLElement>(SELECTORS.container),
  findMessageElements: (root) => collect(root, SELECTORS.message),
  parse(el) {
    const text = cleanText(el.querySelector(SELECTORS.text) ?? el);
    const isIncoming = !el.closest(SELECTORS.outgoingAncestor);
    const id = SELECTORS.idAttrs.map((a) => el.getAttribute(a)).find(Boolean) ?? null;
    return buildMessage('zalo', el, id, text, isIncoming, collectImages(el, SELECTORS.image));
  },
  getBadgeAnchor: (el) => el,
};
