import { pickAdapter } from '@/content/adapters';
import type { PlatformAdapter } from '@/content/adapters/types';
import { type ObserverHandle, startObserver } from '@/content/observer';
import { prepareCollected } from '@/content/pipeline';
import { PLATFORM_MATCHES } from '@/lib/constants';
import type { ContentMessage, LatestMessageReply, LiveMessageUpdate } from '@/lib/messages';
import { canScan, DEFAULT_SETTINGS, getSettings, onSettingsChanged } from '@/lib/settings';
import type { Platform } from '@/lib/types';

export default defineContentScript({
  matches: PLATFORM_MATCHES,
  runAt: 'document_idle',
  main(ctx) {
    let settings = DEFAULT_SETTINGS;
    let activeAdapter: PlatformAdapter | null = null;
    let handle: ObserverHandle | undefined;
    const refresh = () => handle?.refresh();
    const settingsReady = getSettings().then(s => {
      if (settings === DEFAULT_SETTINGS) {
        settings = s;
        refresh();
      }
    });
    ctx.onInvalidated(onSettingsChanged(s => {
      settings = s;
      refresh();
    }));

    const ensureStarted = () => {
      if (activeAdapter) return;
      try {
        const adapter = pickAdapter(window.location);
        if (!adapter) return;
        activeAdapter = adapter;
        handle = startObserver(adapter, ctx, {
          isActive: () => adapter.matches(window.location) && canScan(settings, adapter.platform),
          // Notify only. The open panel requests data from the active tab.
          onPreview: () => {
            if (!document.hidden) void browser.runtime.sendMessage({
              type: 'LATEST_MESSAGE_UPDATED',
              platform: adapter.platform,
              conversationId: handle?.conversationId(),
            } satisfies LiveMessageUpdate).catch(() => undefined);
          },
          onConversationChange: () => {
            if (!document.hidden) void browser.runtime.sendMessage({
              type: 'CONVERSATION_CHANGED',
              platform: adapter.platform,
              conversationId: handle?.conversationId(),
            } satisfies LiveMessageUpdate).catch(() => undefined);
          },
        });
      } catch {
        // Không để lỗi khởi tạo observer chặn việc trả lời Side Panel
      }
    };

    const runAction = async (msg: ContentMessage): Promise<LatestMessageReply> => {
      await settingsReady;
      const adapter = pickAdapter(window.location);
      if (!adapter || !canScan(settings, adapter.platform)) {
        return { ok: false, reason: 'Hãy bật bảo vệ cho trang trò chuyện này trước.' };
      }
      if (msg.type === 'SET_MESSAGE_INCLUDED') {
        // The page notifies the panel afterwards, so it reloads with the new selection.
        if (activeAdapter === adapter) handle?.setIncluded(msg.id, msg.included);
        return {
          ok: true, platform: adapter.platform, selectionMode: handle?.mode(),
          conversationId: handle?.conversationId(), hasMessage: false, text: '', links: [], images: [],
        };
      }
      if (msg.type === 'SET_SELECTION_MODE') {
        if (activeAdapter === adapter) handle?.setMode(msg.mode);
      }
      const snapshot = settings;
      const container = adapter.getMessageContainer();
      if (!container) return { ok: false, reason: 'Hãy mở một cuộc trò chuyện trước.' };
      // Ensure conversation switches (e.g. Zalo SPA without URL change) reset before reading collected messages.
      if (activeAdapter === adapter) handle?.syncConversation();
      const conversationId = activeAdapter === adapter ? handle?.conversationId() : undefined;
      const selectionMode = activeAdapter === adapter ? handle?.mode() : 'latest';
      // Everything collected from the green line down (latest) or user-ticked (custom).
      const collected = activeAdapter === adapter ? handle?.collected() ?? [] : [];
      const data = await prepareCollected(collected, snapshot);
      if (snapshot !== settings || !adapter.matches(window.location)) return { ok: false };
      if (data) {
        const { platform, text, links, images } = data.payload;
        return {
          ok: true, hasMessage: true, platform, selectionMode, conversationId, text, links, images,
          count: data.count, total: handle?.total(), imageIds: data.imageIds, linkIds: data.linkIds,
          textTruncated: data.textTruncated, overLimit: handle?.overLimit(),
        };
      }
      if (activeAdapter === adapter && handle?.total()) {
        return {
          ok: true, platform: adapter.platform, selectionMode, conversationId,
          hasMessage: false, text: '', links: [], images: [], count: 0, total: handle.total(),
          overLimit: handle.overLimit(),
        };
      }
      return {
        ok: true, platform: adapter.platform, selectionMode, conversationId,
        hasMessage: false, text: '', links: [], images: [],
      };
    };

    const handleContentMessage = (
      msg: ContentMessage,
      sender: { id?: string },
      sendResponse: (reply: LatestMessageReply) => void,
    ) => {
      if (sender.id !== browser.runtime.id) return;
      if (msg?.type !== 'GET_LATEST_MESSAGE' && msg?.type !== 'SET_MESSAGE_INCLUDED' && msg?.type !== 'SET_SELECTION_MODE') return;
      void runAction(msg).then(sendResponse).catch(() => sendResponse({ ok: false }));
      return true;
    };

    // Đăng ký handler ngay lập tức (cả onMessage lẫn isolated-world hook cho executeScript)
    browser.runtime.onMessage.addListener(handleContentMessage);
    const isolatedGlobal = globalThis as {
      __scamshieldAction?: (m: ContentMessage) => Promise<LatestMessageReply>;
    };
    isolatedGlobal.__scamshieldAction = runAction;
    ctx.onInvalidated(() => {
      browser.runtime.onMessage.removeListener(handleContentMessage);
      if (isolatedGlobal.__scamshieldAction === runAction) {
        delete isolatedGlobal.__scamshieldAction;
      }
    });

    ensureStarted();
    // Hỗ trợ SPA chuyển từ facebook.com -> facebook.com/messages hoặc discord.com/app -> /channels
    ctx.addEventListener(window, 'wxt:locationchange', ensureStarted);
  },
});
