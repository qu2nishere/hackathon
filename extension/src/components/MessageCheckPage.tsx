import { type ClipboardEvent, useCallback, useEffect, useRef, useState } from 'react';
import { AnalysisReport } from '@/components/AnalysisReport';
import { PLATFORM_LIST, PlatformIcon } from '@/components/PlatformIcons';
import { encodeImageBlob } from '@/content/extract/images';
import { CATEGORY_LABEL, MAX_IMAGES, MAX_TEXT_LENGTH } from '@/lib/constants';
import type {
  AnalyzeReply,
  ContentMessage,
  ExtMessage,
  LatestMessageReply,
  LiveMessageUpdate,
} from '@/lib/messages';
import { buildPayload } from '@/lib/payload';
import { canScan, type Settings } from '@/lib/settings';
import type { AnalyzeResponse, ImagePayload, Platform } from '@/lib/types';

interface MessageCheckPageProps {
  settings: Settings;
  onRequireConsent: () => void;
  onChecked: () => void;
  /** The active chat tab is now another platform (Zalo -> Facebook...): the panel goes back to "Bảo vệ". */
  onPlatformChange?: (platform: Platform) => void;
}

const PLATFORM_NAME: Record<Platform, string> = Object.fromEntries(
  PLATFORM_LIST.map((p) => [p.key, p.label]),
) as Record<Platform, string>;

const LEVEL_META = {
  safe: {
    icon: '✓',
    title: 'An toàn',
    box: 'border-forest-leaf/35 bg-forest-mint/70 text-forest-deep',
  },
  suspicious: {
    icon: '⚠',
    title: 'Đáng ngờ',
    box: 'border-amber-300 bg-amber-50 text-amber-900',
  },
  dangerous: {
    icon: '⛔',
    title: 'Nguy hiểm — có thể là lừa đảo',
    box: 'border-rose-300 bg-rose-50 text-rose-900',
  },
} as const;

/** Trang 2: tự động nhận diện nền tảng, nạp mọi tin nhắn + ảnh từ vạch xanh trở xuống trong khung chat đang mở và cho phép gửi kiểm tra. */
export function MessageCheckPage({ settings, onRequireConsent, onChecked, onPlatformChange }: MessageCheckPageProps) {
  const [detectedPlatform, setDetectedPlatform] = useState<Platform | null>(null);
  const [hasDetectedMessage, setHasDetectedMessage] = useState(false);
  const [collectedCount, setCollectedCount] = useState(0);
  const [allUnticked, setAllUnticked] = useState(false);
  const [text, setText] = useState('');
  const [links, setLinks] = useState<string[]>([]);
  const [images, setImages] = useState<ImagePayload[]>([]);
  // Chat message each image / link came from ('' for images pasted by hand), so ✕ can untick it on the page.
  const [imageIds, setImageIds] = useState<string[]>([]);
  const [linkIds, setLinkIds] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<AnalyzeResponse | null>(null);
  // What the result belongs to: the images as sent (thumbnails in the image report) and whether it was cached.
  const [sentImages, setSentImages] = useState<ImagePayload[]>([]);
  const [resultCached, setResultCached] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const revision = useRef(0);
  // Last chat platform this page loaded from; a tab without a chat in between does not reset it.
  const lastPlatform = useRef<Platform | null>(null);

  const sendTabAction = useCallback(async <T,>(action: ContentMessage): Promise<T | undefined> => {
    return (await browser.runtime.sendMessage({
      type: 'TAB_ACTION',
      action,
    } satisfies ExtMessage)) as T | undefined;
  }, []);

  const loadLatestFromTab = useCallback(async () => {
    const id = ++revision.current;
    const reply = await sendTabAction<LatestMessageReply>({ type: 'GET_LATEST_MESSAGE' }).catch(() => undefined);
    if (id !== revision.current) return;
    const chat = reply?.ok && canScan(settings, reply.platform) ? reply : null;
    if (chat && lastPlatform.current && chat.platform !== lastPlatform.current && onPlatformChange) {
      onPlatformChange(chat.platform); // never show one platform's messages in place of another's
      return;
    }
    if (chat) lastPlatform.current = chat.platform;
    const message = chat?.hasMessage ? chat : null;
    setDetectedPlatform(chat?.platform ?? null);
    setHasDetectedMessage(!!message);
    setCollectedCount(message?.count ?? 0);
    setAllUnticked(Boolean(chat && !chat.hasMessage && chat.total));
    setText(message?.text ?? '');
    setLinks(message?.links ?? []);
    setLinkIds(Object.fromEntries((message?.links ?? []).map((u, i) => [u, message?.linkIds?.[i] ?? ''])));
    const loadedImages = settings.analyzeImages ? message?.images ?? [] : [];
    setImages(loadedImages);
    setImageIds(loadedImages.map((_, i) => message?.imageIds?.[i] ?? ''));
    setResult(null);
    setErrorMsg(null);
  }, [settings, sendTabAction, onPlatformChange]);

  // Tự động nạp khi mở trang, khi chuyển tab và khi có tin nhắn/ảnh mới xuất hiện trong khung chat
  useEffect(() => {
    void loadLatestFromTab();

    const onRuntimeMessage = (
      msg: LiveMessageUpdate,
      sender: { id?: string; tab?: { active?: boolean } },
    ) => {
      if (msg?.type === 'LATEST_MESSAGE_UPDATED' && sender.id === browser.runtime.id && sender.tab?.active && canScan(settings, msg.platform)) {
        void loadLatestFromTab();
      }
    };
    const onTabActivated = () => void loadLatestFromTab();
    const onTabUpdated = (_tabId: number, info: { status?: string }) => {
      if (info.status === 'complete') void loadLatestFromTab();
    };

    browser.runtime.onMessage.addListener(onRuntimeMessage);
    browser.tabs?.onActivated?.addListener(onTabActivated);
    browser.tabs?.onUpdated?.addListener(onTabUpdated);
    return () => {
      revision.current++;
      browser.runtime.onMessage.removeListener(onRuntimeMessage);
      browser.tabs?.onActivated?.removeListener(onTabActivated);
      browser.tabs?.onUpdated?.removeListener(onTabUpdated);
    };
  }, [settings, loadLatestFromTab]);

  // Cho phép dán ảnh trực tiếp bằng Ctrl+V nếu người dùng muốn kiểm tra ảnh thủ công
  const handlePaste = async (e: ClipboardEvent<HTMLTextAreaElement>) => {
    if (!settings.analyzeImages) return;
    const items = [...(e.clipboardData?.items ?? [])].filter((it) => it.type.startsWith('image/'));
    if (!items.length) return;
    const added: ImagePayload[] = [];
    for (const item of items) {
      if (images.length + added.length >= MAX_IMAGES) break;
      const file = item.getAsFile();
      if (!file) continue;
      const encoded = await encodeImageBlob(file);
      if (encoded) added.push(encoded);
    }
    if (added.length) {
      setImages((prev) => [...prev, ...added].slice(0, MAX_IMAGES));
      setImageIds((prev) => [...prev, ...added.map(() => '')].slice(0, MAX_IMAGES));
      setResult(null);
    }
  };

  /** Untick the source message on the chat page; the page then tells the panel to reload. */
  const untickOnPage = (id: string | undefined) => {
    if (id) void sendTabAction({ type: 'SET_MESSAGE_INCLUDED', id, included: false }).catch(() => undefined);
  };
  const removeLink = (target: string) => {
    revision.current++;
    setResult(null);
    setLinks((prev) => prev.filter((u) => u !== target));
    untickOnPage(linkIds[target]);
  };
  const removeImage = (index: number) => {
    revision.current++;
    setResult(null);
    setImages((prev) => prev.filter((_, i) => i !== index));
    setImageIds((prev) => prev.filter((_, i) => i !== index));
    untickOnPage(imageIds[index]);
  };

  const platform = detectedPlatform ?? PLATFORM_LIST.find(p => settings.platforms[p.key])?.key;
  const hasContent = Boolean(platform && (text.trim() || links.length || (settings.analyzeImages && images.length)));

  const handleSend = async () => {
    if (!settings.consentGiven) {
      onRequireConsent();
      return;
    }
    if (!platform || !canScan(settings, platform) || !hasContent || sending) return;
    const id = revision.current;

    setSending(true);
    setErrorMsg(null);
    setResult(null);
    try {
      const payload = buildPayload({ platform, text, links, images: settings.analyzeImages ? images : [] });
      if (!payload) return;
      const reply = (await browser.runtime.sendMessage({
        type: 'ANALYZE',
        payload,
      } satisfies ExtMessage)) as AnalyzeReply | undefined;

      if (id !== revision.current) return;
      if (!reply?.ok) {
        setErrorMsg('Hiện chưa kết nối được với hệ thống phân tích. Vui lòng thử lại sau.');
        return;
      }
      setResult(reply.result);
      setSentImages(payload.images);
      setResultCached(reply.cached);
      onChecked();
    } catch {
      setErrorMsg('Không thể gửi kiểm tra lúc này. Vui lòng thử lại sau.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="animate-drawer-open mt-3 flex flex-1 flex-col gap-3">
      {/* Trạng thái tự động nhận diện & nạp từ cuộc trò chuyện đang mở */}
      <div
        className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-[12.5px] shadow-soft ${
          detectedPlatform
            ? 'border-forest-leaf/30 bg-forest-mint/65 text-forest-deep'
            : 'border-forest-line bg-white text-forest-muted'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          {detectedPlatform ? (
            <>
              <PlatformIcon platform={detectedPlatform} size={20} />
              <span className="truncate font-semibold">
                {hasDetectedMessage
                  ? `Tự động nạp từ ${PLATFORM_NAME[detectedPlatform]}`
                  : allUnticked
                    ? 'Chưa chọn tin nào — tick vòng tròn xanh cạnh tin'
                    : `Đã kết nối ${PLATFORM_NAME[detectedPlatform]} — mở 1 đoạn chat`}
              </span>
              {hasDetectedMessage && (
                <span className="shrink-0 rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-bold">
                  {collectedCount || 1} tin
                </span>
              )}
            </>
          ) : (
            <span className="leading-snug">
              Mở Zalo, Messenger, Instagram hoặc Discord để tự động nạp tin nhắn
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => void loadLatestFromTab()}
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-forest-deep ring-1 ring-forest-line hover:bg-forest-mint/50"
        >
          {detectedPlatform && <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-forest-leaf" />}
          Làm mới
        </button>
      </div>

      {/* Khối hiển thị nội dung tin nhắn, link và hình ảnh đã nạp */}
      <section className="ui-card flex flex-col gap-3 p-3.5">
        <div>
          <div className="mb-1 flex items-center justify-between text-[12px] font-semibold text-forest-muted">
            <label htmlFor="preview-text">Nội dung tin nhắn</label>
            <span className="text-[11px] font-normal">
              {text.length}/{MAX_TEXT_LENGTH}
            </span>
          </div>
          <textarea
            id="preview-text"
            rows={6}
            maxLength={MAX_TEXT_LENGTH}
            value={text}
            onPaste={(e) => void handlePaste(e)}
            onChange={(e) => {
              revision.current++;
              setText(e.target.value);
              setResult(null);
            }}
            placeholder="Tin nhắn đến sẽ tự hiện tại đây (hoặc dán tin nhắn / ảnh bằng Ctrl+V)…"
            className="w-full resize-none rounded-xl border border-forest-line bg-forest-paper/60 p-2.5 text-[13px] leading-relaxed text-forest-ink placeholder:text-forest-muted/65 focus:border-forest-leaf focus:bg-white"
          />
        </div>

        {/* Hình ảnh tự động nạp từ tin nhắn */}
        <div>
          <div className="mb-1.5 flex items-center justify-between text-[12px] font-semibold text-forest-muted">
            <span>
              Hình ảnh đi kèm ({images.length}/{MAX_IMAGES})
            </span>
            {!settings.analyzeImages && (
              <span className="text-[11px] font-medium text-amber-700">Đang tắt gửi ảnh</span>
            )}
          </div>
          {images.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {images.map((img, idx) => (
                <div
                  key={idx}
                  className="relative h-16 w-16 overflow-hidden rounded-xl border border-forest-line bg-forest-paper shadow-sm"
                >
                  <img
                    src={`data:${img.mime};base64,${img.data}`}
                    alt={`Ảnh đính kèm ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    aria-label={`Bỏ ảnh ${idx + 1}`}
                    onClick={() => removeImage(idx)}
                    className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-forest-ink/80 text-[10px] font-bold text-white hover:bg-rose-600"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-forest-line bg-forest-paper/50 px-3 py-2.5 text-[12px] text-forest-muted">
              Chưa có hình ảnh — ảnh trong tin nhắn mới sẽ tự động nạp vào đây.
            </div>
          )}
        </div>

        {/* Đường link tự động nạp nếu tin nhắn có chứa link */}
        {links.length > 0 && (
          <div>
            <div className="mb-1 text-[12px] font-semibold text-forest-muted">
              Đường link đi kèm ({links.length})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {links.map((u) => (
                <span
                  key={u}
                  className="inline-flex max-w-full items-center gap-1 rounded-full border border-forest-line bg-forest-mint/60 px-2.5 py-0.5 text-[11.5px] font-medium text-forest-deep"
                >
                  <span className="max-w-[240px] truncate">{u}</span>
                  <button
                    type="button"
                    aria-label={`Bỏ đường link ${u}`}
                    onClick={() => removeLink(u)}
                    className="ml-0.5 text-forest-muted hover:text-rose-600"
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}

        <p className="text-[11px] leading-snug text-forest-muted">
          Không gửi tên người gửi, ảnh đại diện hay mã cuộc trò chuyện.
        </p>
      </section>

      {/* Nút gửi kiểm tra */}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          disabled={!hasContent || sending}
          onClick={() => void handleSend()}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-forest-leaf px-4 py-2.5 text-[14px] font-semibold text-white shadow-soft-green transition-all hover:bg-forest-deep active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
        >
          {sending ? 'Đang gửi kiểm tra…' : 'Gửi kiểm tra'}
        </button>

      </div>

      {/* Thông báo lỗi thân thiện */}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-[12.5px] font-medium text-amber-900"
        >
          {errorMsg}
        </div>
      )}

      {/* Kết quả phân tích */}
      {result && (
        <section
          aria-live="polite"
          className={`rounded-2xl border p-3 text-[13px] shadow-soft ${LEVEL_META[result.risk_level].box}`}
        >
          <div className="flex items-center justify-between gap-2 font-bold">
            <span>
              {LEVEL_META[result.risk_level].icon} {LEVEL_META[result.risk_level].title}
            </span>
            <span className="rounded-full bg-white/80 px-2 py-0.5 text-[12px]">
              {Math.round(result.risk_score * 100)}%
            </span>
          </div>
          {result.category !== 'none' && (
            <div className="mt-1 text-[12px] font-semibold">
              Phân loại: {CATEGORY_LABEL[result.category] ?? result.category}
            </div>
          )}
          {result.reasons.length > 0 && (
            <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[12.5px]">
              {result.reasons.slice(0, 3).map((r, i) => (
                <li key={`${r.code}-${i}`}>{r.message}</li>
              ))}
            </ul>
          )}
          {result.advice && (
            <p className="mt-2 rounded-xl bg-white/75 px-2.5 py-1.5 text-[12px] leading-snug text-forest-ink">
              {result.advice}
            </p>
          )}
        </section>
      )}

      {/* Báo cáo chi tiết: nội dung tin nhắn, từng ảnh, từng đường link */}
      {result && <AnalysisReport result={result} images={sentImages} cached={resultCached} />}
    </div>
  );
}
