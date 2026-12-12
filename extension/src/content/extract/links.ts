import { MAX_LINKS } from '@/lib/constants';

const WRAPPERS = new Set(['l.facebook.com', 'lm.facebook.com', 'l.messenger.com', 'l.instagram.com']);

export function normalizeUrl(raw: string): string | null {
  try {
    let url = new URL(raw);
    if (WRAPPERS.has(url.hostname)) {
      const target = url.searchParams.get('u');
      if (target) url = new URL(target);
    }
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

export function extractLinks(el: Element): string[] {
  const links = new Set<string>();
  for (const anchor of el.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const href = anchor.getAttribute('href')?.trim();
    if (!href || href.startsWith('#')) continue;
    const link = normalizeUrl(anchor.href);
    if (link) links.add(link);
    if (links.size === MAX_LINKS) break;
  }
  return [...links];
}
