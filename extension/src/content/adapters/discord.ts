import { extractLinks } from '@/content/extract/links';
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

// Discord's own file hosts: an attachment is shown as an image (sent as a photo), and its "open original" link
// is part of the app, not something the sender wrote.
const ATTACHMENT_HOSTS = new Set(['cdn.discordapp.com', 'media.discordapp.net']);

/** Links written in the message text only (not the attachment, embed or reply-preview links around it). */
function messageLinks(content: Element | null): string[] {
  if (!content) return [];
  return extractLinks(content).filter((u) => !ATTACHMENT_HOSTS.has(new URL(u).hostname));
}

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
  getConversationKey: () => window.location.pathname.replace(/\/+$/, '') || null,
  findMessageElements: (root) => collect(root, SELECTORS.message),
  parse(el) {
    const content = el.querySelector(SELECTORS.content);
    const text = cleanText(content, SELECTORS.removeFromContent);
    const me = selfName();
    const author = authorOf(el);
    // Unknown direction requires the same explicit opt-in as outgoing messages.
    const isIncoming = Boolean(me && author && author !== me);
    return buildMessage('discord', el, el.id, text, isIncoming, collectImages(el, SELECTORS.image), messageLinks(content));
  },
};
