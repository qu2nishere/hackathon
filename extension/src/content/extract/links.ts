import { MAX_LINKS } from '@/lib/constants';

// Bắt cả link không có http (vd. abc.xyz/login). Bỏ qua phần sau @ (email).
const URL_RE = /(?<![@\w])((?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:\/[^\s<>"'`]*)?)/gi;
const WRAPPER_HOSTS = /(^|\.)(l\.facebook\.com|l\.messenger\.com|lm\.facebook\.com)$/i;

export function unwrap(url: string): string {
  try {
    const u = new URL(url);
    if (WRAPPER_HOSTS.test(u.hostname)) return u.searchParams.get('u') ?? url;
    return url;
  } catch {
    return url;
  }
}

export function normalizeUrl(raw: string): string | null {
  let s = raw.trim().replace(/[).,;:!?\]}>]+$/, '');
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(unwrap(s));
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function extractLinks(el: Element, text: string): string[] {
  const set = new Set<string>();
  el.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((a) => {
    const n = normalizeUrl(a.href);
    if (n) set.add(n);
  });
  for (const m of text.matchAll(URL_RE)) {
    const n = m[1] ? normalizeUrl(m[1]) : null;
    if (n) set.add(n);
  }
  return [...set].slice(0, MAX_LINKS);
}
