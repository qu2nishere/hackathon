import { ApiError, getHealth, postAnalyze, postFeedback } from '@/lib/api';
import { cacheGet, cacheSet } from '@/lib/cache';
import { IMAGE_MAX_BYTES, RATE_LIMIT_PAUSE_MS, RETRY_DELAY_MS } from '@/lib/constants';
import type { AnalyzeReply, ContentMessage, ExtMessage, FeedbackReply, FetchImageReply, HealthReply } from '@/lib/messages';
import { getSettings } from '@/lib/settings';
import { bumpStats } from '@/lib/stats';
import type { AnalyzeRequest, AnalyzeResponse, ImagePayload } from '@/lib/types';

let pausedUntil = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ALLOWED_MIMES = new Set<ImagePayload['mime']>(['image/jpeg', 'image/png', 'image/webp']);

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function handleFetchImage(url: string): Promise<FetchImageReply> {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return { ok: false };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    try {
      const res = await fetch(parsed.toString(), { signal: ctrl.signal });
      if (!res.ok) return { ok: false };
      const rawMime = (res.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
      const mime = (ALLOWED_MIMES.has(rawMime as ImagePayload['mime']) ? rawMime : 'image/jpeg') as ImagePayload['mime'];
      const buf = await res.arrayBuffer();
      if (!buf.byteLength || buf.byteLength > IMAGE_MAX_BYTES) return { ok: false };
      return { ok: true, image: { data: arrayBufferToBase64(buf), mime } };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return { ok: false };
  }
}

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

function isChatUrl(u?: string): boolean {
  if (!u) return false;
  try {
    const parsed = new URL(u);
    const h = parsed.hostname;
    return (
      h === 'messenger.com' ||
      h.endsWith('.messenger.com') ||
      ((h === 'facebook.com' || h.endsWith('.facebook.com')) && parsed.pathname.startsWith('/messages')) ||
      h === 'chat.zalo.me' ||
      h === 'web.telegram.org' ||
      h === 'discord.com'
    );
  } catch {
    return false;
  }
}

async function findChatTab(): Promise<{ id: number; host: string } | null> {
  const lastFocusedActive = await browser.tabs.query({ active: true, lastFocusedWindow: true }).catch(() => []);
  const allActive = await browser.tabs.query({ active: true }).catch(() => []);
  const allTabs = await browser.tabs.query({}).catch(() => []);

  const chatTab = [...lastFocusedActive, ...allActive, ...allTabs].find((t) => t.id != null && isChatUrl(t.url));
  if (chatTab?.id != null && chatTab.url) {
    return { id: chatTab.id, host: new URL(chatTab.url).hostname };
  }

  const fallback = [...lastFocusedActive, ...allActive].find((t) => t.id != null);
  if (fallback?.id != null) {
    let host = 'unknown';
    if (fallback.url) {
      try {
        host = new URL(fallback.url).hostname;
      } catch {
        host = 'unknown';
      }
    }
    return { id: fallback.id, host };
  }
  return null;
}

async function handleTabAction(action: ContentMessage): Promise<unknown> {
  const target = await findChatTab();
  if (!target) return { ok: false, reason: 'Không tìm thấy tab trò chuyện đang mở.' };

  // Bước 1: thử gửi trực tiếp qua tabs.sendMessage nếu content script đã sẵn sàng
  let sendErr = '';
  try {
    const reply = await browser.tabs.sendMessage(target.id, action);
    if (reply !== undefined) return reply;
  } catch (err) {
    sendErr = err instanceof Error ? err.message : String(err);
  }

  // Bước 2: nạp content script vào isolated world rồi gọi trực tiếp handler qua executeScript
  if (!browser.scripting?.executeScript) {
    return {
      ok: false,
      reason: `Thiếu quyền scripting trên ${target.host}${sendErr ? ` (${sendErr})` : ''}. Hãy xóa và Load unpacked lại tiện ích.`,
    };
  }

  try {
    await browser.scripting.executeScript({
      target: { tabId: target.id },
      files: ['/content-scripts/content.js'],
    });
    const results = await browser.scripting.executeScript({
      target: { tabId: target.id },
      func: async (msg: ContentMessage) => {
        const g = globalThis as { __scamshieldAction?: (m: ContentMessage) => Promise<unknown> };
        if (typeof g.__scamshieldAction !== 'function') {
          return { ok: false, reason: 'Content script chưa khởi tạo handler trong tab.' };
        }
        return g.__scamshieldAction(msg);
      },
      args: [action],
    });
    const out = results?.[0]?.result;
    if (out !== undefined) return out;
    return { ok: false, reason: `executeScript trả về rỗng (${target.host}).` };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, reason: `Không thể truy cập tab ${target.host}: ${msg}` };
  }
}

export default defineBackground(() => {
  const enableSidePanelOnClick = () => {
    void browser.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: true }).catch(() => undefined);
  };
  enableSidePanelOnClick();

  browser.runtime.onInstalled.addListener(({ reason }) => {
    enableSidePanelOnClick();
    if (reason === 'install') void browser.runtime.openOptionsPage(); // màn hình đồng ý quyền riêng tư
  });

  browser.runtime.onMessage.addListener((msg: ExtMessage, _sender, sendResponse) => {
    const run = (): Promise<unknown> | null => {
      switch (msg?.type) {
        case 'ANALYZE': return handleAnalyze(msg);
        case 'FEEDBACK': return handleFeedback(msg);
        case 'HEALTH': return handleHealth();
        case 'FETCH_IMAGE': return handleFetchImage(msg.url);
        case 'TAB_ACTION': return handleTabAction(msg.action);
        default: return null;
      }
    };
    const task = run();
    if (!task) return;
    task.then(sendResponse).catch((e) => sendResponse({ ok: false, error: String(e), status: 0 }));
    return true; // giữ kênh mở cho phản hồi bất đồng bộ
  });
});
