import { extractLinks } from '@/content/extract/links';
import { SCAN_LINE_HOST_CLASS } from '@/content/ui/scanStartLine';
import { buildMessage, cleanText, collect, collectImages } from './utils';
import type { PlatformAdapter } from './types';

// Checked against www.instagram.com/direct on 12/12/2026 (DOM structure only, see tests/fixtures/instagram.html).
// Instagram's classes are generated (x1n2onr6...): only data-pagelet, role and aria are used.
//   [data-pagelet="IGDMessagesList"]                     the conversation; the inbox list and the composer are
//                                                         other pagelets and are never read
//     div > div[role="group"] > div > div               one row: [avatar slot (incoming only)] + [bubble column]
//       div[role="article"]                              one message
//         div[role="presentation"]                       the text bubble (absent on the quoted message of a reply)
//     [data-igd-message-actions-hidden]                  hover buttons (react, reply, more), outside the article
//     reactions, sender names, dates, "replied to"       outside the article too
const SELECTORS = {
  container: '[data-pagelet="IGDMessagesList"]',
  message: '[role="article"]',
  text: '[role="presentation"]',
  image: 'img',
  // Never part of a message: hover buttons and the avatar link (photos can sit in a role="button" viewer link)
  noise: '[data-igd-message-actions-hidden], a[role="link"]',
  group: '[role="group"]',
};

function messageText(article: HTMLElement): string {
  // Only the bubble text. The quoted message of a reply has no presentation bubble: it is someone's
  // earlier message and is read where it was sent.
  return collect(article, SELECTORS.text)
    .filter((n) => !n.parentElement?.closest(SELECTORS.text))
    .map((n) => cleanText(n).trim())
    .filter(Boolean)
    .join('\n');
}

/**
 * Links the sender wrote, from the text bubble only. Instagram's own pages are left out: a story reply or a shared
 * post carries links to instagram.com/stories/..., /p/... that are part of the app, not of what was written.
 */
function messageLinks(article: HTMLElement): string[] {
  const links = collect(article, SELECTORS.text).flatMap((n) => extractLinks(n));
  return [...new Set(links)].filter((u) => {
    const host = new URL(u).hostname;
    return host !== 'instagram.com' && !host.endsWith('.instagram.com');
  });
}

/**
 * Incoming rows have an avatar slot (empty, or the sender's avatar on the last message of a run) before the
 * bubble column; own rows have the bubble column alone. A "replied to" line above a bubble has text, so it is
 * not taken for the slot.
 */
function isIncoming(article: HTMLElement): boolean {
  const group = article.closest(SELECTORS.group);
  if (!group) return false; // unknown layout: never assume it is the other side
  for (let cur: Element | null = article; cur && cur !== group; cur = cur.parentElement) {
    let slot = cur.previousElementSibling;
    while (slot && slot.classList.contains(SCAN_LINE_HOST_CLASS)) slot = slot.previousElementSibling;
    if (!slot) continue;
    if (!slot.textContent?.trim() || slot.querySelector('a[role="link"] img')) return true;
  }
  return false;
}

export const instagramAdapter: PlatformAdapter = {
  platform: 'instagram',
  matches: (loc) =>
    (loc.hostname === 'instagram.com' || loc.hostname.endsWith('.instagram.com')) && loc.pathname.startsWith('/direct'),
  getMessageContainer: () => document.querySelector<HTMLElement>(SELECTORS.container),
  getConversationKey() {
    const path = window.location.pathname.replace(/\/+$/, '');
    const header = document.querySelector('[data-pagelet="IGDInboxHeaderOffMsys"] h2')?.textContent?.trim() ?? '';
    return header ? `${path}|${header}` : path || null;
  },
  findMessageElements: (root) => collect(root, SELECTORS.message),
  parse(article) {
    const images = collectImages(article, SELECTORS.image, SELECTORS.noise);
    return buildMessage('instagram', article, null, messageText(article), isIncoming(article), images, messageLinks(article));
  },
};
