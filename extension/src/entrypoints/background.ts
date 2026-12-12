import { ApiError, getHealth, postAnalyze, postFeedback } from '@/lib/api';
import { cacheGet, cacheSet } from '@/lib/cache';
import { RATE_LIMIT_PAUSE_MS, RETRY_DELAY_MS } from '@/lib/constants';
import type { AnalyzeReply, ExtMessage, FeedbackReply, HealthReply } from '@/lib/messages';
import { getSettings } from '@/lib/settings';
import { bumpStats } from '@/lib/stats';
import type { AnalyzeRequest, AnalyzeResponse } from '@/lib/types';

let pausedUntil = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function analyzeWithRetry(serverUrl: string, payload: AnalyzeRequest): Promise<AnalyzeResponse> {
  try {
    return await postAnalyze(serverUrl, payload);
  } catch (e) {
    const status = e instanceof ApiError ? e.status : 0;
    // Thử lại khi mất mạng/timeout (0) hoặc lỗi máy chủ tạm thời; 503 (chưa sẵn sàng) thì không.
    const retryable = status === 0 || (status >= 500 && status !== 503);
    if (!retryable) throw e;
    await sleep(RETRY_DELAY_MS);
    return postAnalyze(serverUrl, payload);
  }
}

async function handleAnalyze(msg: Extract<ExtMessage, { type: 'ANALYZE' }>): Promise<AnalyzeReply> {
  if (Date.now() < pausedUntil) return { ok: false, error: 'RATE_LIMITED', status: 429 };
  const cached = await cacheGet(msg.cacheKey);
  if (cached) return { ok: true, result: cached, cached: true };

  const { serverUrl } = await getSettings();
  try {
    const result = await analyzeWithRetry(serverUrl, msg.payload);
    await cacheSet(msg.cacheKey, result);
    await bumpStats(result.risk_level !== 'safe');
    return { ok: true, result, cached: false };
  } catch (e) {
    const status = e instanceof ApiError ? e.status : 0;
    if (status === 429) pausedUntil = Date.now() + RATE_LIMIT_PAUSE_MS;
    console.warn('[ScamShield] analyze failed', status); // không log nội dung
    return { ok: false, error: e instanceof Error ? e.message : String(e), status };
  }
}

async function handleHealth(): Promise<HealthReply> {
  try {
    const { serverUrl } = await getSettings();
    return { ok: true, health: await getHealth(serverUrl) };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

async function handleFeedback(msg: Extract<ExtMessage, { type: 'FEEDBACK' }>): Promise<FeedbackReply> {
  try {
    const { serverUrl } = await getSettings();
    await postFeedback(serverUrl, msg.payload);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') void browser.runtime.openOptionsPage(); // màn hình đồng ý quyền riêng tư
  });

  browser.runtime.onMessage.addListener((msg: ExtMessage, _sender, sendResponse) => {
    const run = (): Promise<unknown> => {
      switch (msg.type) {
        case 'ANALYZE': return handleAnalyze(msg);
        case 'FEEDBACK': return handleFeedback(msg);
        case 'HEALTH': return handleHealth();
      }
    };
    run().then(sendResponse).catch((e) => sendResponse({ ok: false, error: String(e), status: 0 }));
    return true; // giữ kênh mở cho phản hồi bất đồng bộ
  });
});
