import { CACHE_MAX_ENTRIES, CACHE_TTL_MS } from './constants';
import type { AnalyzeResponse, ImageReport, LinkReport, TextReport } from './types';

// Privacy (AGENTS.md, document.md 6.10): only levels, scores, reasons and domains are kept. Never the message
// text, the text given to the model, OCR text, QR content or full URLs. A cached result is restored without them.
type CachedText = Omit<TextReport, 'model_input' | 'flagged_excerpt'>;
type CachedImage = Omit<ImageReport, 'ocr_text' | 'model_input' | 'qr_payloads' | 'links'>;
type CachedLink = Omit<LinkReport, 'url' | 'final_url'> & { index: number };

type Entry = {
  result: Omit<AnalyzeResponse, 'url_analysis' | 'image_analysis' | 'text_report' | 'image_reports' | 'link_report'>;
  links: Array<{ index: number; level: AnalyzeResponse['risk_level']; score: number }>;
  text?: CachedText | null;
  images?: CachedImage[];
  linkReport?: CachedLink[];
  created: number;
  accessed: number;
};

const KEY = 'analyzeCacheV3';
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
  const link_report = (entry.linkReport ?? []).map(({ index, ...l }) => {
    const url = hrefs[index] ?? l.domain; // links found in the text or in images are shown by domain only
    return { ...l, url, final_url: url };
  });
  return {
    ...entry.result, url_analysis, image_analysis: [],
    text_report: entry.text ? { ...entry.text, model_input: '', flagged_excerpt: null } : null,
    image_reports: (entry.images ?? []).map(i => ({ ...i, ocr_text: '', model_input: '', qr_payloads: [], links: [] })),
    link_report,
  };
}

export async function cacheSet(key: string, r: AnalyzeResponse, hrefs: string[]): Promise<void> {
  const all = await load();
  const { request_id, risk_level, risk_score, category, reasons, advice, model_version, processing_ms } = r;
  const links = r.url_analysis.map(u => ({
    index: hrefs.indexOf(u.url), level: u.risk_level, score: u.risk_score,
  })).filter(u => u.index >= 0);
  let text: CachedText | null = null;
  if (r.text_report) {
    const { model_input: _dropped, flagged_excerpt: _excerpt, ...rest } = r.text_report;
    text = rest;
  }
  const images = (r.image_reports ?? []).map(
    ({ ocr_text: _o, model_input: _m, qr_payloads: _q, links: _l, ...rest }) => rest,
  );
  const linkReport = (r.link_report ?? []).map(({ url, final_url: _f, ...rest }) => ({ ...rest, index: hrefs.indexOf(url) }));
  const now = Date.now();
  all[key] = {
    result: {
      request_id, risk_level, risk_score, category, reasons, advice, model_version, processing_ms, text_analysis: null,
      ai_image_model_version: r.ai_image_model_version ?? null,
    },
    links, text, images, linkReport, created: now, accessed: now,
  };
  const keys = Object.keys(all);
  if (keys.length > CACHE_MAX_ENTRIES) {
    keys.sort((a, b) => all[a]!.accessed - all[b]!.accessed)
      .slice(0, keys.length - CACHE_MAX_ENTRIES).forEach(k => delete all[k]);
  }
  await browser.storage.session.set({ [KEY]: all });
}
