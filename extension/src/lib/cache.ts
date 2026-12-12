// cache.ts — chỉ lưu hash → kết quả, đã bỏ ocr_text. storage.session mất khi đóng trình duyệt.
import { CACHE_MAX_ENTRIES, CACHE_TTL_MS } from './constants';
import type { AnalyzeResponse } from './types';

type Entry = { r: AnalyzeResponse; t: number };
const KEY = 'analyzeCache';

async function load(): Promise<Record<string, Entry>> {
  const r = await browser.storage.session.get(KEY);
  return (r[KEY] as Record<string, Entry> | undefined) ?? {};
}

export async function cacheGet(key: string): Promise<AnalyzeResponse | null> {
  const all = await load();
  const e = all[key];
  if (!e) return null;
  if (Date.now() - e.t > CACHE_TTL_MS) {
    delete all[key];
    await browser.storage.session.set({ [KEY]: all });
    return null;
  }
  return e.r;
}

export async function cacheSet(key: string, r: AnalyzeResponse): Promise<void> {
  const all = await load();
  const stripped: AnalyzeResponse = {
    ...r,
    image_analysis: r.image_analysis.map((i) => ({ ...i, ocr_text: '' })),
  };
  all[key] = { r: stripped, t: Date.now() };
  const keys = Object.keys(all);
  if (keys.length > CACHE_MAX_ENTRIES) {
    keys
      .sort((a, b) => all[a]!.t - all[b]!.t)
      .slice(0, keys.length - CACHE_MAX_ENTRIES)
      .forEach((k) => delete all[k]);
  }
  await browser.storage.session.set({ [KEY]: all });
}
