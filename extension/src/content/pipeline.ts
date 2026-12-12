import { MAX_IMAGES, MAX_LINKS } from '@/lib/constants';
import { buildPayload } from '@/lib/payload';
import { canScan, type Settings } from '@/lib/settings';
import type { NormalizedMessage } from '@/lib/types';
import { encodeImages } from './extract/images';

/** Turn a collected DOM message into the payload shown in (and sent from) the Side Panel. */
export async function prepareMessage(m: NormalizedMessage, settings: Settings) {
  if (!canScan(settings, m.platform) || !m.isIncoming) return null;
  const images = settings.analyzeImages ? await encodeImages(m.images, m.platform) : [];
  return buildPayload({ ...m, images });
}

/**
 * Merge every message collected from the green line down (oldest first) into one Side Panel payload:
 * only messages from the other side, texts in conversation order, links and images in the same order up to the server limits.
 */
export async function prepareCollected(msgs: NormalizedMessage[], settings: Settings) {
  const usable = msgs.filter((m) => canScan(settings, m.platform) && m.isIncoming);
  const first = usable[0];
  if (!first) return null;
  const text = usable.map((m) => m.text.trim()).filter(Boolean).join('\n');
  const links: string[] = [];
  const linkIds: string[] = [];
  for (const m of usable) {
    for (const url of m.links) {
      if (links.length >= MAX_LINKS || links.includes(url)) continue;
      links.push(url);
      linkIds.push(m.id);
    }
  }
  const images: Awaited<ReturnType<typeof encodeImages>> = [];
  const imageIds: string[] = [];
  for (const m of settings.analyzeImages ? usable : []) {
    for (const ref of m.images) {
      if (images.length >= MAX_IMAGES) break;
      const encoded = await encodeImages([ref], first.platform);
      images.push(...encoded);
      encoded.forEach(() => imageIds.push(m.id));
    }
  }
  const payload = buildPayload({ platform: first.platform, text, links, images });
  return payload && { payload, count: usable.length, imageIds, linkIds };
}
