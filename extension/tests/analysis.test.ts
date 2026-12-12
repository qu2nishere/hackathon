import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import { contentHash } from '@/lib/hash';
import { buildPayload } from '@/lib/payload';
import { saveSettings } from '@/lib/settings';
import { getStats } from '@/lib/stats';
import { analyze } from '@/lib/analysis';

const request = (text: string) => buildPayload({ platform: 'instagram', text, links: [], images: [] })!;
const url = 'https://example.org/private';
const result = {
  request_id: 'test', risk_level: 'dangerous', risk_score: 1, category: 'other_scam',
  advice: '', reasons: [], model_version: 'test', text_analysis: null, processing_ms: 1,
  url_analysis: [{ url, final_url: url, domain: 'example.org', risk_level: 'dangerous', flags: [] }],
  image_analysis: [{ index: 0, ocr_text: 'private-ocr', qr_payloads: ['private-qr'] }],
  text_report: {
    model_input: 'private-model-input urltoken', model_used: true, skipped_reason: null, scam_probability: 0.9,
    flagged_excerpt: 'private-excerpt urltoken', windows: 4,
    category: 'other_scam', risk_level: 'dangerous', risk_score: 0.8,
    reasons: [{ code: 'TEXT_MODEL_SCAM', message: 'Nội dung giống tin nhắn lừa đảo (độ tin cậy 90%)', weight: 0.8 }],
  },
  image_reports: [{
    index: 0, ocr_text: 'private-ocr', model_input: 'private-ocr urltoken', text_scam_probability: 0.7,
    ai_generated: { probability: 0.9, is_ai: true, threshold: 0.711, model_version: 'clip-test' },
    qr_payloads: ['https://example.net/private-qr'], links: ['https://example.net/private-qr'],
    skipped_reason: null, risk_level: 'suspicious', risk_score: 0.5,
    reasons: [{ code: 'IMAGE_AI_GENERATED', message: 'Ảnh có dấu hiệu được tạo bằng AI (90%)', weight: 0.1 }],
  }],
  link_report: [
    { url, final_url: url, domain: 'example.org', sources: [{ kind: 'message', image_index: null }],
      risk_level: 'dangerous', risk_score: 1, flags: ['BLACKLISTED'], domain_age_days: null, reasons: [] },
    { url: 'https://example.net/private-qr', final_url: 'https://example.net/private-qr', domain: 'example.net',
      sources: [{ kind: 'image', image_index: 0 }], risk_level: 'suspicious', risk_score: 0.4, flags: [],
      domain_age_days: 3, reasons: [] },
  ],
};

beforeEach(async () => {
  fakeBrowser.reset();
  await saveSettings({ consentGiven: true, enabled: true });
});
afterEach(() => { vi.unstubAllGlobals(); });

it('sends even short raw text and hashes complete images', async () => {
  const p = request(' O\u200b  ');
  expect(p.text).toBe(' O\u200b  ');
  expect(Object.keys(p.client)).toEqual(['version']);
  const imageHash = (tail: string) => contentHash({ ...p, images: [{ mime: 'image/jpeg', data: 'a'.repeat(90) + tail }] });
  expect(await imageHash('a')).not.toEqual(await imageHash('b'));
});

it('limits concurrent calls, shares duplicate work and keeps stats consistent', async () => {
  let running = 0, peak = 0;
  const fetcher = vi.fn(async () => {
    peak = Math.max(peak, ++running);
    await new Promise(resolve => setTimeout(resolve, 15));
    running--;
    return Response.json(result);
  });
  vi.stubGlobal('fetch', fetcher);
  const replies = await Promise.all(['1','2','3','4','5','6','1'].map(t => analyze(request(t))));
  expect(replies.every(r => r.ok)).toBe(true);
  expect(peak).toBe(3);
  expect(fetcher).toHaveBeenCalledTimes(6);
  expect(await getStats()).toEqual({ checked: 6, warned: 6 });
});

it('does not persist URLs, OCR, QR, images or message text, and restores flagged hrefs', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(result)));
  const payload = { ...request('private-text'), links: [url] };
  await analyze(payload);
  const cached = await analyze(payload);
  expect(cached.ok && cached.cached && cached.result.url_analysis[0]?.url).toBe(url);
  // The three reports survive the cache without private content
  const r = cached.ok ? cached.result : null;
  expect(r?.text_report).toMatchObject({ model_input: '', flagged_excerpt: null, windows: 4, scam_probability: 0.9, risk_level: 'dangerous' });
  expect(r?.image_reports?.[0]).toMatchObject({ ocr_text: '', model_input: '', links: [], qr_payloads: [],
    text_scam_probability: 0.7, ai_generated: { is_ai: true } });
  expect(r?.link_report?.map(l => [l.url, l.domain, l.sources[0]?.kind])).toEqual([
    [url, 'example.org', 'message'], ['example.net', 'example.net', 'image'],
  ]);
  expect(JSON.stringify(await fakeBrowser.storage.session.get(null))).not.toContain('private');
  await saveSettings({ consentGiven: false });
  expect((await analyze(payload)).ok).toBe(false);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('rechecks permission before releasing queued work', async () => {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  vi.stubGlobal('fetch', vi.fn(async () => { await wait; return Response.json(result); }));
  const work = Promise.all(['a','b','c','d'].map(t => analyze(request(t))));
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
  await saveSettings({ enabled: false });
  release();
  await work;
  expect(fetch).toHaveBeenCalledTimes(3);
});

it('does not retry a 503 response', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 503 })));
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  try {
    expect(await analyze(request('x'))).toMatchObject({ ok: false, status: 503 });
    expect(fetch).toHaveBeenCalledTimes(1);
  } finally {
    warning.mockRestore();
  }
});

it('gives requests with images more time and does not retry them on a timeout', async () => {
  const { analyzeTimeout } = await import('@/lib/api');
  const img = { mime: 'image/jpeg' as const, data: 'a' };
  expect(analyzeTimeout(request('x'))).toBe(8000);
  expect(analyzeTimeout({ ...request('x'), images: [img, img] })).toBe(8000 + 2 * 12_000);
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network'); }));
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  try {
    expect(await analyze({ ...request('y'), images: [img] })).toMatchObject({ ok: false, status: 0 });
    expect(fetch).toHaveBeenCalledTimes(1);
  } finally {
    warning.mockRestore();
  }
});
