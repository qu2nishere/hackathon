import { CACHE_MAX_ENTRIES, CACHE_TTL_MS } from './constants';
import type { AnalyzeResponse } from './types';

type Entry = {
  result: Omit<AnalyzeResponse, 'url_analysis' | 'image_analysis'>;
  links: Array<{ index: number; level: AnalyzeResponse['risk_level']; score: number }>;
  created: number;
  accessed: number;
};

const KEY = 'analyzeCacheV2';
async function load(): Promise<Record<string, Entry>> {
  const stored = await browser.storage.session.get(KEY);
  return (stored[KEY] as Record<string, Entry> | undefined) ?? {};
}

export async function cacheGet(key: string, hrefs: string[]): Promise<AnalyzeResponse | null> {
  const all = await load();
  const entry = all[key];
  if (!entry) return null;
  if (Date.now() - entry.created >= CACHE_TTL_MS) {
    delete all[key];
    await browser.storage.session.set({ [KEY]: all });
    return null;
  }
  entry.accessed = Date.now();
  await browser.storage.session.set({ [KEY]: all });
  // Rebuild clickable targets from this message only. Never persist URLs or QR data.
  const url_analysis = entry.links.flatMap(({ index, level, score }) => {
    const url = hrefs[index];
    return url ? [{
      url, final_url: url, domain: new URL(url).hostname, risk_level: level, risk_score: score,
      flags: [], domain_age_days: null,
    }] : [];
  });
  return { ...entry.result, url_analysis, image_analysis: [] };
}

export async function cacheSet(key: string, r: AnalyzeResponse, hrefs: string[]): Promise<void> {
  const all = await load();
  const { request_id, risk_level, risk_score, category, reasons, advice, model_version, processing_ms } = r;
  const links = r.url_analysis.map(u => ({
    index: hrefs.indexOf(u.url), level: u.risk_level, score: u.risk_score,
  })).filter(u => u.index >= 0);
  const now = Date.now();
  all[key] = {
    result: { request_id, risk_level, risk_score, category, reasons, advice, model_version, processing_ms, text_analysis: null },
    links, created: now, accessed: now,
  };
  const keys = Object.keys(all);
  if (keys.length > CACHE_MAX_ENTRIES) {
    keys.sort((a, b) => all[a]!.accessed - all[b]!.accessed)
      .slice(0, keys.length - CACHE_MAX_ENTRIES).forEach(k => delete all[k]);
  }
  await browser.storage.session.set({ [KEY]: all });
}
