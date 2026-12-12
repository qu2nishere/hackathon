import { buildMessage, cleanText, collect, collectImages } from './utils';
import type { PlatformAdapter } from './types';

// Synthetic Web K/A fixtures checked 2026-12-12. VERIFY against live chats.
const SELECTORS = {
  K: {
    direction: 'is-in',
    id: 'data-mid',
    container: '.bubbles-inner',
    message: '.bubble[data-mid]',
    text: '.message',
    image: 'img.media-photo',
    remove: ['.time', '.time-inner', '.reactions', '.name'],
  },
  A: {
    direction: 'own',
    id: 'data-message-id',
    container: '.MessageList',
    message: '.Message[data-message-id]',
    text: '.text-content',
    image: '.media-inner img, img.full-media',
    remove: ['.MessageMeta', '.Reactions'],
  },
};
const isA = () => location.pathname.startsWith('/a');
const S = () => (isA() ? SELECTORS.A : SELECTORS.K);

export const telegramAdapter: PlatformAdapter = {
  platform: 'telegram',
  matches: (loc) => loc.hostname === 'web.telegram.org',
  getMessageContainer: () => document.querySelector<HTMLElement>(S().container),
  findMessageElements: (root) => collect(root, S().message),
  parse(el) {
    const s = S();
    const text = cleanText(el.querySelector(s.text), s.remove);
    const isIncoming = el.classList.contains(s.direction) !== isA();
    const id = el.getAttribute(s.id);
    return buildMessage('telegram', el, id, text, isIncoming, collectImages(el, s.image));
  },
};
