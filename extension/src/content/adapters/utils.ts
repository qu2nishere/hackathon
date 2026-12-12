import { MIN_IMAGE_SIDE } from '@/lib/constants';
import { extractLinks } from '@/content/extract/links';
import { textOf } from '@/lib/text';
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
  if (!removeSelectors.length) return textOf(el);
  const clone = el.cloneNode(true) as HTMLElement;
  clone.querySelectorAll(removeSelectors.join(',')).forEach((n) => n.remove());
  return clone.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

export function collectImages(el: Element, selector: string): ImageRef[] {
  return [...el.querySelectorAll<HTMLImageElement>(selector)]
    .filter((img) => (img.naturalWidth || img.width) >= MIN_IMAGE_SIDE && (img.naturalHeight || img.height) >= MIN_IMAGE_SIDE)
    .map((img) => ({ src: img.currentSrc || img.src, el: img }));
}

export function buildMessage(
  platform: Platform, el: HTMLElement, id: string | null, text: string, isIncoming: boolean, images: ImageRef[],
): NormalizedMessage | null {
  const links = extractLinks(el, text);
  if (!text && !links.length && !images.length) return null;
  return { id: id || sha256Sync(`${platform}|${text}|${links.join(',')}`), platform, isIncoming, text, links, images, element: el };
}
