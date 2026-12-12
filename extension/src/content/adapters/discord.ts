import { cleanText, collect, collectImages, buildMessage } from './utils';
import type { PlatformAdapter } from './types';

// Synthetic fixture checked 2026-12-12. VERIFY against a live account.
const SELECTORS = {
  container: 'ol[data-list-id="chat-messages"]',
  message: 'li[id^="chat-messages-"]',
  content: '[id^="message-content-"]',
  username: '[id^="message-username-"]',
  image: 'img[src*="/attachments/"]',
  selfName: 'section[aria-label] [class*="panelTitleContainer"]', // VERIFY: tên tài khoản ở góc dưới trái
  removeFromContent: ['[class*="timestamp"]', '[class*="edited"]'],
};

function selfName(): string | null {
  return document.querySelector(SELECTORS.selfName)?.textContent?.trim() || null;
}

/** Tin liên tiếp của cùng người không có header tên → đi ngược lên tìm tên gần nhất. */
function authorOf(li: Element): string {
  let cur: Element | null = li;
  for (let i = 0; cur && i < 50; i++, cur = cur.previousElementSibling) {
    const u = cur.querySelector(SELECTORS.username);
    if (u) return u.textContent?.trim() ?? '';
  }
  return '';
}

export const discordAdapter: PlatformAdapter = {
  platform: 'discord',
  matches: (loc) => loc.hostname === 'discord.com' && loc.pathname.startsWith('/channels'),
  getMessageContainer: () => document.querySelector<HTMLElement>(SELECTORS.container),
  findMessageElements: (root) => collect(root, SELECTORS.message),
  parse(el) {
    const text = cleanText(el.querySelector(SELECTORS.content), SELECTORS.removeFromContent);
    const me = selfName();
    const author = authorOf(el);
    // Unknown direction requires the same explicit opt-in as outgoing messages.
    const isIncoming = Boolean(me && author && author !== me);
    return buildMessage('discord', el, el.id, text, isIncoming, collectImages(el, SELECTORS.image));
  },
};
