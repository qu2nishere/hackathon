import { MIN_IMAGE_SIDE } from '@/lib/constants';
import { extractLinks } from '@/content/extract/links';
import { sha256Sync } from './hashSync';
import type { ImageRef, NormalizedMessage, Platform } from '@/lib/types';

/** Trả về các phần tử khớp selector trong root (gồm cả root nếu nó khớp). */
export function collect(root: Node, selector: string): HTMLElement[] {
  if (!(root instanceof HTMLElement)) return [];
  const out = root.matches(selector) ? [root] : [];
  root.querySelectorAll<HTMLElement>(selector).forEach((el) => out.push(el));
  return out;
}

/** Lấy text sau khi bỏ các phần tử phụ (giờ gửi, reaction…). */
export function cleanText(el: Element | null, removeSelectors: string[] = []): string {
  if (!el) return '';
  if (!removeSelectors.length && !el.querySelector('br')) return el.textContent ?? '';
  const clone = el.cloneNode(true) as HTMLElement;
  if (removeSelectors.length) clone.querySelectorAll(removeSelectors.join(',')).forEach((n) => n.remove());
  clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  return clone.textContent ?? '';
}

export function isLargeElement(el: Element): boolean {
  const rect = el.getBoundingClientRect();
  if (el instanceof HTMLImageElement) {
    const w = rect.width || el.width || el.naturalWidth;
    const h = rect.height || el.height || el.naturalHeight;
    return w >= MIN_IMAGE_SIDE && h >= MIN_IMAGE_SIDE;
  }
  return rect.width >= MIN_IMAGE_SIDE && rect.height >= MIN_IMAGE_SIDE;
}

function extractCssBgUrl(el: Element): string | null {
  try {
    const bg = getComputedStyle(el).backgroundImage;
    const m = /url\(["']?([^"')]+)["']?\)/.exec(bg);
    const url = m?.[1]?.trim();
    if (!url || url === 'none') return null;
    if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:') || url.startsWith('data:image/')) {
      return url;
    }
    return null;
  } catch {
    return null;
  }
}

export function collectImages(el: Element, selector: string, excludeSelector?: string): ImageRef[] {
  const seen = new Set<string>();
  const out: ImageRef[] = [];

  const imgs = el.matches(selector)
    ? [el as HTMLImageElement]
    : [...el.querySelectorAll<HTMLImageElement>(selector)];

  for (const img of imgs) {
    if (excludeSelector && img.closest(excludeSelector)) continue;
    const src = img.currentSrc || img.src;
    if (!src || !isLargeElement(img)) continue;
    if (seen.has(src)) continue;
    seen.add(src);
    out.push({ src, el: img });
  }

  // Fallback cho giao diện render ảnh bằng CSS background-image
  if (!out.length) {
    const bgSelector = '[role="img"], [style*="background-image"]';
    const bgNodes = el.matches(bgSelector)
      ? [el]
      : [...el.querySelectorAll<HTMLElement>(bgSelector)];
    for (const node of bgNodes) {
      if (excludeSelector && node.closest(excludeSelector)) continue;
      if (!isLargeElement(node)) continue;
      const src = extractCssBgUrl(node);
      if (!src || seen.has(src)) continue;
      seen.add(src);
      out.push({ src, el: null });
    }
  }

  return out;
}

export function buildMessage(
  platform: Platform, el: HTMLElement, id: string | null, text: string, isIncoming: boolean, images: ImageRef[],
  links: string[] = extractLinks(el), // adapters pass their own when the element holds UI links (story previews...)
): NormalizedMessage | null {
  if (!text.trim() && !links.length && !images.length) return null;
  // Image-only messages have no text to hash: include the image sources so two photos never share an id.
  const imageKey = text.trim() || links.length ? '' : `|${images.map((i) => i.src).join(',')}`;
  return {
    id: id || sha256Sync(`${platform}|${text}|${links.join(',')}${imageKey}`),
    platform, isIncoming, text, links, images, element: el,
  };
}
