import { pickAdapter } from '@/content/adapters';
import type { PlatformAdapter } from '@/content/adapters/types';
import { encodeImages } from '@/content/extract/images';
import { startObserver } from '@/content/observer';
import { processMessage } from '@/content/pipeline';
import { MAX_TEXT_LENGTH, PLATFORM_MATCHES } from '@/lib/constants';
import type { ContentMessage, InjectDemoReply, LatestMessageReply, LiveMessageUpdate } from '@/lib/messages';
import { DEFAULT_SETTINGS, getSettings, onSettingsChanged } from '@/lib/settings';
import type { NormalizedMessage, Platform } from '@/lib/types';

const DEMO_TEXT =
  'Vietcombank thông báo: tài khoản của quý khách sẽ bị khóa trong 24h. Vui lòng nhập mã OTP xác minh gấp tại ';
const DEMO_LINK = 'https://vietcornbank-xacminh.top';

/** Tạo 1 phần tử DOM tin nhắn đến khớp cấu trúc của từng nền tảng (dùng DOM API thuần) để kiểm thử luồng DOM → Side Panel. */
function createDemoBubble(platform: Platform): HTMLElement {
  const makeContent = () => {
    const frag = document.createDocumentFragment();
    frag.append(document.createTextNode(DEMO_TEXT));
    const a = document.createElement('a');
    a.href = DEMO_LINK;
    a.textContent = DEMO_LINK;
    a.style.color = '#15803d';
    a.style.textDecoration = 'underline';
    frag.append(a);
    return frag;
  };

  if (platform === 'messenger') {
    const row = document.createElement('div');
    row.setAttribute('role', 'row');
    row.style.cssText = 'display:flex;justify-content:flex-start;padding:8px 12px;';
    const bubble = document.createElement('div');
    bubble.setAttribute('dir', 'auto');
    bubble.style.cssText =
      'max-width:70%;background:#e6f7ec;color:#12291d;border:1px solid #16a34a;border-radius:16px;padding:10px 14px;font-size:14px;';
    bubble.append(makeContent());
    row.append(bubble);
    return row;
  }

  if (platform === 'discord') {
    const li = document.createElement('li');
    li.id = `chat-messages-demo-${Date.now()}`;
    li.style.cssText = 'list-style:none;padding:8px 16px;';
    const user = document.createElement('span');
    user.id = `message-username-demo-${Date.now()}`;
    user.textContent = 'Tin mẫu ScamShield';
    user.style.cssText = 'display:block;font-weight:700;color:#16a34a;margin-bottom:4px;';
    const content = document.createElement('div');
    content.id = `message-content-demo-${Date.now()}`;
    content.append(makeContent());
    li.append(user, content);
    return li;
  }

  if (platform === 'telegram') {
    const isA = window.location.pathname.startsWith('/a');
    const wrap = document.createElement('div');
    if (isA) {
      wrap.className = 'Message';
      wrap.setAttribute('data-message-id', `demo-${Date.now()}`);
      const txt = document.createElement('div');
      txt.className = 'text-content';
      txt.append(makeContent());
      wrap.append(txt);
    } else {
      wrap.className = 'bubble is-in';
      wrap.setAttribute('data-mid', `demo-${Date.now()}`);
      const txt = document.createElement('div');
      txt.className = 'message';
      txt.append(makeContent());
      wrap.append(txt);
    }
    return wrap;
  }

  // Zalo
  const wrap = document.createElement('div');
  wrap.setAttribute('data-component', 'message-content-view');
  wrap.setAttribute('data-id', `demo-${Date.now()}`);
  const txt = document.createElement('div');
  txt.setAttribute('data-component', 'text-container');
  txt.style.cssText = 'background:#e6f7ec;color:#12291d;border:1px solid #16a34a;border-radius:12px;padding:10px 12px;';
  txt.append(makeContent());
  wrap.append(txt);
  return wrap;
}

export default defineContentScript({
  matches: PLATFORM_MATCHES,
  runAt: 'document_idle',
  main(ctx) {
    let settings = DEFAULT_SETTINGS;
    const settingsReady = getSettings().then((s) => {
      settings = s;
      return s;
    });
    const unsubSettings = onSettingsChanged((s) => (settings = s));
    ctx.onInvalidated(unsubSettings);

    let activeAdapter: PlatformAdapter | null = null;

    const serialize = async (m: NormalizedMessage) => ({
      platform: m.platform,
      text: m.text.slice(0, MAX_TEXT_LENGTH),
      links: m.links,
      images: settings.analyzeImages ? await encodeImages(m.images, m.platform) : [],
    });

    const pushPreview = (m: NormalizedMessage) => {
      void serialize(m)
        .then((data) =>
          browser.runtime
            .sendMessage({ type: 'LATEST_MESSAGE_UPDATED', ...data } satisfies LiveMessageUpdate)
            .catch(() => undefined),
        )
        .catch(() => undefined);
    };

    const ensureStarted = () => {
      if (activeAdapter) return;
      try {
        const adapter = pickAdapter(window.location);
        if (!adapter) return;
        activeAdapter = adapter;
        startObserver(adapter, ctx, {
          isActive: () => settings.consentGiven && settings.enabled && settings.platforms[adapter.platform],
          includeOwn: () => settings.scanOwnMessages,
          onMessages: (msgs) => msgs.forEach((m) => void processMessage(m, () => settings, adapter)),
          onPreview: pushPreview,
        });
      } catch {
        // Không để lỗi khởi tạo observer chặn việc trả lời Side Panel
      }
    };

    const runAction = async (msg: ContentMessage): Promise<LatestMessageReply | InjectDemoReply> => {
      if (msg?.type === 'INJECT_DEMO_DOM') {
        try {
          ensureStarted();
          const adapter = activeAdapter ?? pickAdapter(window.location);
          if (!adapter) {
            return {
              ok: false,
              reason: `Trang hiện tại (${window.location.hostname}) chưa phải khung trò chuyện được hỗ trợ.`,
            };
          }
          const container = adapter.getMessageContainer();
          if (!container) {
            return {
              ok: false,
              reason: `Đã nhận diện ${adapter.platform} nhưng chưa tìm thấy khung danh sách tin nhắn — hãy mở 1 cuộc trò chuyện trước.`,
            };
          }
          const el = createDemoBubble(adapter.platform);
          container.appendChild(el);
          el.scrollIntoView({ behavior: 'smooth', block: 'end' });
          const parsed = adapter.parse(el);
          if (parsed) pushPreview(parsed);
          return { ok: true, platform: adapter.platform };
        } catch (err) {
          return { ok: false, reason: `Lỗi chèn tin mẫu: ${err instanceof Error ? err.message : String(err)}` };
        }
      }

      if (msg?.type === 'GET_LATEST_MESSAGE') {
        ensureStarted();
        const adapter = activeAdapter ?? pickAdapter(window.location);
        if (!adapter) return { ok: false, reason: `unsupported:${window.location.hostname}` };
        try {
          await settingsReady;
          const container = adapter.getMessageContainer();
          if (!container) {
            return {
              ok: true,
              platform: adapter.platform,
              hasMessage: false,
              text: '',
              links: [],
              images: [],
            };
          }
          const els = adapter.findMessageElements(container);
          let fallbackLatest: NormalizedMessage | null = null;
          for (let i = els.length - 1; i >= 0; i--) {
            const parsed = adapter.parse(els[i]!);
            if (!parsed) continue;
            if (!fallbackLatest) fallbackLatest = parsed;
            if (!parsed.isIncoming && !settings.scanOwnMessages) continue;
            const data = await serialize(parsed);
            return { ok: true, hasMessage: true, ...data };
          }
          if (fallbackLatest) {
            const data = await serialize(fallbackLatest);
            return { ok: true, hasMessage: true, ...data };
          }
          return {
            ok: true,
            platform: adapter.platform,
            hasMessage: false,
            text: '',
            links: [],
            images: [],
          };
        } catch {
          return {
            ok: true,
            platform: adapter.platform,
            hasMessage: false,
            text: '',
            links: [],
            images: [],
          };
        }
      }

      return { ok: false };
    };

    const handleContentMessage = (
      msg: ContentMessage,
      _sender: unknown,
      sendResponse: (reply: LatestMessageReply | InjectDemoReply) => void,
    ) => {
      if (msg?.type !== 'INJECT_DEMO_DOM' && msg?.type !== 'GET_LATEST_MESSAGE') return;
      void runAction(msg).then(sendResponse);
      return true;
    };

    // Đăng ký handler ngay lập tức (cả onMessage lẫn isolated-world hook cho executeScript)
    browser.runtime.onMessage.addListener(handleContentMessage);
    const isolatedGlobal = globalThis as {
      __scamshieldAction?: (m: ContentMessage) => Promise<LatestMessageReply | InjectDemoReply>;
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
