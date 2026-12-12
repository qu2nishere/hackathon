import { buildMessage, cleanText, collect, collectImages } from './utils';
import type { PlatformAdapter } from './types';

// Checked against chat.zalo.me on 12/12/2026 (DOM structure only, see tests/fixtures/zalo.html):
//   div.chat-item                       one row; the sender's avatar (.zavatar-container) sits here, outside the bubble
//     div.chat-message[data-component="bubble-message"]   the bubble, also holds the send time
//       div[data-component="message-content-view"]        ONE per message: text, photo, reaction bar
//         [data-component="message-text-content"] span.text     the message text
//         img.zimg-el[data-z-element-type="image"]              a photo in the message (blob: URL)
//         .message-reaction-container .emoji-sizer               hidden reaction bar: "/-strong", "/-heart", ":>", ...
//   Received messages carry data-id="div_ReceivedMsg_*" / "div_LastReceivedMsg_*".
const SELECTORS = {
  container: '#messageViewScroll, [id*="messageView"]',
  // Only the content view: matching .chat-message too read every message twice (and its send time)
  message: '[data-component="message-content-view"]',
  text: '[data-component="message-text-content"]',
  // Never part of the message: reaction bar, send time, avatar, hover menu
  noise: [
    '.message-reaction-container', '.emoji-list-wrapper', '.emoji-sizer', '.msg-reaction-icon',
    '.card-send-time', '.message-content-send-time-wrapper', '.zavatar-container', '.zavatar',
    '.floating-menu-wrapper',
  ],
  image: 'img.zimg-el, img[data-z-element-type="image"]',
  received: '[data-id*="ReceivedMsg"]',
  sent: '[data-id*="SentMsg"], [data-id*="MyMsg"]',
  outgoingAncestor: '.chat-item.me, .me, [class*="--me"]',
  idAttr: 'data-qid',
};

function messageText(el: HTMLElement): string {
  // Text messages only. Photos and stickers have no text block: never fall back to the whole bubble,
  // which held the reaction codes and the send time.
  const parts = collect(el, SELECTORS.text).map((n) => cleanText(n, SELECTORS.noise).trim()).filter(Boolean);
  return parts.join('\n');
}

/** Incoming only when Zalo marks it as received; an unknown layout is treated as our own message. */
function isIncoming(el: HTMLElement): boolean {
  if (el.closest(SELECTORS.outgoingAncestor) || el.querySelector(SELECTORS.sent)) return false;
  return Boolean(el.matches(SELECTORS.received) || el.querySelector(SELECTORS.received));
}

function messageId(el: HTMLElement): string | null {
  return (
    el.getAttribute(SELECTORS.idAttr) ??
    el.querySelector(`[${SELECTORS.idAttr}]`)?.getAttribute(SELECTORS.idAttr) ??
    el.closest('[data-component="bubble-message"]')?.id ??
    null
  ) || null;
}

export const zaloAdapter: PlatformAdapter = {
  platform: 'zalo',
  matches: (loc) => loc.hostname === 'chat.zalo.me',
  getMessageContainer: () => document.querySelector<HTMLElement>(SELECTORS.container),
  findMessageElements: (root) => collect(root, SELECTORS.message),
  parse(el) {
    const images = collectImages(el, SELECTORS.image, SELECTORS.noise.join(','));
    return buildMessage('zalo', el, messageId(el), messageText(el), isIncoming(el), images);
  },
};
