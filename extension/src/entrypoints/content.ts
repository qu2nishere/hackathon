import { pickAdapter } from '@/content/adapters';
import { encodeImages } from '@/content/extract/images';
import { startObserver } from '@/content/observer';
import { processMessage } from '@/content/pipeline';
import { MAX_TEXT_LENGTH, PLATFORM_MATCHES } from '@/lib/constants';
import type { ContentMessage, LatestMessageReply } from '@/lib/messages';
import { getSettings, onSettingsChanged } from '@/lib/settings';

export default defineContentScript({
  matches: PLATFORM_MATCHES,
  runAt: 'document_idle',
  async main(ctx) {
    const adapter = pickAdapter(window.location);
    if (!adapter) return;

    let settings = await getSettings();
    onSettingsChanged((s) => (settings = s));

    const handleContentMessage = (
      msg: ContentMessage,
      _sender: unknown,
      sendResponse: (reply: LatestMessageReply) => void,
    ) => {
      if (msg?.type !== 'GET_LATEST_MESSAGE') return;
      void (async () => {
        const container = adapter.getMessageContainer();
        if (!container) {
          sendResponse({ ok: false });
          return;
        }
        const els = adapter.findMessageElements(container);
        for (let i = els.length - 1; i >= 0; i--) {
          const parsed = adapter.parse(els[i]!);
          if (!parsed) continue;
          if (!parsed.isIncoming && !settings.scanOwnMessages) continue;
          const images = settings.analyzeImages ? await encodeImages(parsed.images) : [];
          sendResponse({
            ok: true,
            platform: parsed.platform,
            text: parsed.text.slice(0, MAX_TEXT_LENGTH),
            links: parsed.links,
            images,
          });
          return;
        }
        sendResponse({ ok: false });
      })().catch(() => sendResponse({ ok: false }));
      return true;
    };

    browser.runtime.onMessage.addListener(handleContentMessage);
    ctx.onInvalidated(() => browser.runtime.onMessage.removeListener(handleContentMessage));

    startObserver(adapter, ctx, {
      isActive: () => settings.consentGiven && settings.enabled && settings.platforms[adapter.platform],
      includeOwn: () => settings.scanOwnMessages,
      onMessages: (msgs) => msgs.forEach((m) => void processMessage(m, () => settings, adapter)),
    });
  },
});
