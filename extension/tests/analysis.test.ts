import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import { contentHash } from '@/lib/hash';
import { buildPayload } from '@/lib/payload';
import { saveSettings } from '@/lib/settings';
import { getStats } from '@/lib/stats';
import { analyze } from '@/lib/analysis';

const request = (text: string) => buildPayload({ platform: 'telegram', text, links: [], images: [] })!;
const url = 'https://example.org/private';
const result = {
  request_id: 'test', risk_level: 'dangerous', risk_score: 1, category: 'other_scam',
  advice: '', reasons: [], model_version: 'test', text_analysis: null, processing_ms: 1,
  url_analysis: [{ url, final_url: url, domain: 'example.org', risk_level: 'dangerous', flags: [] }],
  image_analysis: [{ index: 0, ocr_text: 'private-ocr', qr_payloads: ['private-qr'] }],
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
