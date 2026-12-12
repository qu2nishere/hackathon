import { buildMessage, cleanText, collect, collectImages } from './utils';
import type { PlatformAdapter } from './types';

// VERIFY: kiểm tra trên web.telegram.org/k và /a — ngày: ____ — người: ____
const K = {
  container: '.bubbles-inner',
  message: '.bubble[data-mid]',
  text: '.message',
  image: 'img.media-photo',
  remove: ['.time', '.time-inner', '.reactions', '.name'],
};
const A = {
  container: '.MessageList',
  message: '.Message[data-message-id]',
  text: '.text-content',
  image: '.media-inner img, img.full-media',
  remove: ['.MessageMeta', '.Reactions'],
};
const isA = () => location.pathname.startsWith('/a');
const S = () => (isA() ? A : K);

export const telegramAdapter: PlatformAdapter = {
  platform: 'telegram',
  matches: (loc) => loc.hostname === 'web.telegram.org',
  getMessageContainer: () => document.querySelector<HTMLElement>(S().container),
  findMessageElements: (root) => collect(root, S().message),
  parse(el) {
    const s = S();
    const text = cleanText(el.querySelector(s.text), s.remove);
    const isIncoming = isA() ? !el.classList.contains('own') : el.classList.contains('is-in');
    const id = el.getAttribute(isA() ? 'data-message-id' : 'data-mid');
    return buildMessage('telegram', el, id, text, isIncoming, collectImages(el, s.image));
  },
  getBadgeAnchor: (el) => el.querySelector<HTMLElement>(S().text) ?? el,
};
