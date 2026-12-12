import { CLIENT_VERSION, MAX_IMAGES, MAX_LINKS, MAX_TEXT_LENGTH } from './constants';
import type { AnalyzeRequest } from './types';

type Input = Pick<AnalyzeRequest, 'platform' | 'text' | 'links' | 'images'>;

export function buildPayload({ platform, text, links, images }: Input): AnalyzeRequest | null {
  // Keep the newest text, counting code points including the separators between messages.
  const raw = Array.from(text).slice(-MAX_TEXT_LENGTH).join('');
  if (!raw.trim() && !links.length && !images.length) return null;
  return {
    platform, text: raw, links: links.slice(0, MAX_LINKS), images: images.slice(0, MAX_IMAGES),
    lang: 'vi', client: { version: CLIENT_VERSION },
  };
}
