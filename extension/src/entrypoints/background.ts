import { analyze } from '@/lib/analysis';
import { getHealth, postFeedback } from '@/lib/api';
import { IMAGE_MAX_BYTES, IMAGE_MAX_EDGE, IMAGE_QUALITY } from '@/lib/constants';
import type { ContentMessage, ExtMessage, FeedbackReply, FetchImageReply, HealthReply } from '@/lib/messages';
import { canScan, getSettings } from '@/lib/settings';
import type { ImagePayload, Platform } from '@/lib/types';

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

async function reencodeBlobInWorker(blob: Blob): Promise<ImagePayload | null> {
  if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas === 'undefined') return null;
  const bmp = await createImageBitmap(blob);
  try {
    const scale = Math.min(1, IMAGE_MAX_EDGE / Math.max(bmp.width, bmp.height));
    const canvas = new OffscreenCanvas(Math.round(bmp.width * scale), Math.round(bmp.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    for (const quality of [IMAGE_QUALITY, 0.65, 0.5]) {
      const outBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
      if (outBlob.size > 0 && outBlob.size <= IMAGE_MAX_BYTES) {
        return { data: arrayBufferToBase64(await outBlob.arrayBuffer()), mime: 'image/jpeg' };
      }
    }
    return null;
  } finally {
    bmp.close();
  }
}

async function handleFetchImage(url: string, platform: Platform): Promise<FetchImageReply> {
  try {
    const s = await getSettings();
    if (!s.analyzeImages || !canScan(s, platform)) return { ok: false };
    const parsed = new URL(url);
    const cdns = ['fbcdn.net', 'fbsbx.com', 'cdn.discordapp.com', 'media.discordapp.net', 'zdn.vn', 'cdninstagram.com'];
    if (!cdns.some(h => parsed.hostname === h || parsed.hostname.endsWith('.' + h))) return { ok: false };
    if (parsed.protocol !== 'https:') return { ok: false };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    try {
      const res = await fetch(parsed.toString(), { signal: ctrl.signal, credentials: 'include', redirect: 'error', cache: 'no-store' });
      if (!res.ok) return { ok: false };
      const rawMime = (res.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
      const isAllowed = ALLOWED_MIMES.has(rawMime as ImagePayload['mime']);
      const blob = await res.blob();
      if (!blob.size) return { ok: false };
      if (isAllowed && blob.size <= IMAGE_MAX_BYTES) {
        return {
          ok: true,
          image: { data: arrayBufferToBase64(await blob.arrayBuffer()), mime: rawMime as ImagePayload['mime'] },
        };
      }
      const compressed = await reencodeBlobInWorker(blob);
      return compressed ? { ok: true, image: compressed } : { ok: false };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return { ok: false };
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
    const s = await getSettings();
    if (!canScan(s, msg.payload.platform)) return { ok: false };
    await postFeedback(s.serverUrl, { ...msg.payload, text: s.feedbackIncludeText ? msg.payload.text : null });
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
      ((h === 'instagram.com' || h.endsWith('.instagram.com')) && parsed.pathname.startsWith('/direct')) ||
      h === 'discord.com'
    );
  } catch {
    return false;
  }
}

async function findChatTab(): Promise<{ id: number; host: string } | null> {
  const lastFocusedActive = await browser.tabs.query({ active: true, lastFocusedWindow: true }).catch(() => []);
  const chatTab = lastFocusedActive.find(t => t.id != null && isChatUrl(t.url));
  if (chatTab?.id != null && chatTab.url) {
    return { id: chatTab.id, host: new URL(chatTab.url).hostname };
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
    void browser.storage.session.remove(['analyzeCache', 'analyzeCacheV2', 'analyzeCacheV3']);
    if (reason === 'install') void browser.runtime.openOptionsPage(); // màn hình đồng ý quyền riêng tư
  });

  browser.runtime.onMessage.addListener((msg: ExtMessage, _sender, sendResponse) => {
    if (_sender.id !== browser.runtime.id) return;
    const run = (): Promise<unknown> | null => {
      switch (msg?.type) {
        case 'ANALYZE': return analyze(msg.payload);
        case 'FEEDBACK': return handleFeedback(msg);
        case 'HEALTH': return handleHealth();
        case 'FETCH_IMAGE': return handleFetchImage(msg.url, msg.platform);
        case 'TAB_ACTION': return handleTabAction(msg.action);
        default: return null;
      }
    };
    const task = run();
    if (!task) return;
    task.then(sendResponse).catch(() => sendResponse({ ok: false, error: 'UNAVAILABLE', status: 0 }));
    return true; // giữ kênh mở cho phản hồi bất đồng bộ
  });
});
