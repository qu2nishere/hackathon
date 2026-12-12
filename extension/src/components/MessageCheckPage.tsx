import { type ClipboardEvent, useCallback, useEffect, useRef, useState } from 'react';
import { AnalysisReport } from '@/components/AnalysisReport';
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  CheckIcon,
  ClockHistoryIcon,
  CloseIcon,
  FlagIcon,
  ImageIcon,
  LinkIcon,
  RefreshIcon,
  SearchChatIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
} from '@/components/Icons';
import { PLATFORM_LIST, PlatformIcon } from '@/components/PlatformIcons';
import { encodeImageBlob } from '@/content/extract/images';
import { CATEGORY_LABEL, INITIAL_SCAN_LIMIT, MAX_IMAGES, MAX_TEXT_LENGTH } from '@/lib/constants';
import type {
  AnalyzeReply,
  ContentMessage,
  ExtMessage,
  FeedbackReply,
  LatestMessageReply,
  LiveMessageUpdate,
  SelectionMode,
} from '@/lib/messages';
import { buildPayload } from '@/lib/payload';
import { canScan, type Settings } from '@/lib/settings';
import type { AnalyzeResponse, ImagePayload, Platform, RiskLevel } from '@/lib/types';

interface MessageCheckPageProps {
  settings: Settings;
  onRequireConsent: () => void;
  onChecked: () => void;
  /** The active chat tab is now another platform or conversation: the panel goes back to "Bảo vệ". */
  onPlatformChange?: (platform: Platform) => void;
}

const PLATFORM_NAME: Record<Platform, string> = Object.fromEntries(
  PLATFORM_LIST.map((p) => [p.key, p.label]),
) as Record<Platform, string>;

const VERDICT_META: Record<
  RiskLevel,
  {
    title: string;
    subtitle: string;
    cardCls: string;
    iconBg: string;
    meterFill: string;
    meterCount: number;
    meterLabel: string;
    adviceTitle: string;
  }
> = {
  safe: {
    title: 'Chưa thấy dấu hiệu lừa đảo',
    subtitle: 'Nội dung này trông bình thường.',
    cardCls: 'border-forest-leaf/35 bg-forest-mint/70 text-forest-ink',
    iconBg: 'bg-forest-leaf text-white',
    meterFill: 'bg-forest-leaf',
    meterCount: 1,
    meterLabel: 'Mức rủi ro: Thấp',
    adviceTitle: 'Lưu ý nhỏ',
  },
  suspicious: {
    title: 'Cần cảnh giác',
    subtitle: 'Có một số dấu hiệu đáng ngờ trong tin nhắn này.',
    cardCls: 'border-amber-300 bg-amber-50 text-amber-950',
    iconBg: 'bg-amber-500 text-white',
    meterFill: 'bg-amber-500',
    meterCount: 2,
    meterLabel: 'Mức rủi ro: Trung bình',
    adviceTitle: 'Bạn nên làm gì?',
  },
  dangerous: {
    title: 'Nguy hiểm — có thể là lừa đảo',
    subtitle: 'Phát hiện dấu hiệu lừa đảo rõ ràng.',
    cardCls: 'border-rose-300 bg-rose-50 text-rose-950',
    iconBg: 'bg-rose-600 text-white',
    meterFill: 'bg-rose-600',
    meterCount: 3,
    meterLabel: 'Mức rủi ro: Cao',
    adviceTitle: 'Bạn nên làm gì ngay?',
  },
};

function cleanReasonText(message: string): string {
  return message
    .replace(/\s*\(độ tin cậy \d+%\)/gi, '')
    .replace(/\s*\(\d+%\)/g, '')
    .trim();
}

function shortLinkLabel(url: string): string {
  try {
    const u = new URL(url);
    return u.hostname + (u.pathname !== '/' ? u.pathname : '');
  } catch {
    return url;
  }
}

/** Trang 2: chọn tin theo 2 chế độ (Tin nhắn gần nhất / Tùy chọn) và kiểm tra dấu hiệu lừa đảo. */
export function MessageCheckPage({ settings, onRequireConsent, onChecked, onPlatformChange }: MessageCheckPageProps) {
  const [detectedPlatform, setDetectedPlatform] = useState<Platform | null>(null);
  const [selectionMode, setSelectionMode] = useState<SelectionMode>('latest');
  const [switchingMode, setSwitchingMode] = useState(false);
  const [hasDetectedMessage, setHasDetectedMessage] = useState(false);
  const [collectedCount, setCollectedCount] = useState(0);
  const [allUnticked, setAllUnticked] = useState(false);
  const [text, setText] = useState('');
  const [textTruncated, setTextTruncated] = useState(false);
  /** Chat messages left unticked because they go over MAX_TEXT_LENGTH. */
  const [overLimit, setOverLimit] = useState(0);
  /** The pasted / typed text was longer than MAX_TEXT_LENGTH and got cut. */
  const [inputCut, setInputCut] = useState(false);
  const textLength = Array.from(text).length;
  const [links, setLinks] = useState<string[]>([]);
  const [images, setImages] = useState<ImagePayload[]>([]);
  // Chat message each image / link came from ('' for images pasted by hand), so ✕ can untick it on the page.
  const [imageIds, setImageIds] = useState<string[]>([]);
  const [linkIds, setLinkIds] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [result, setResult] = useState<AnalyzeResponse | null>(null);
  const [resultHash, setResultHash] = useState('');
  const [resultPlatform, setResultPlatform] = useState<Platform>('zalo');
  const [sentText, setSentText] = useState('');
  const [sentImages, setSentImages] = useState<ImagePayload[]>([]);
  const [resultCached, setResultCached] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackState, setFeedbackState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  const revision = useRef(0);
  const modeSwitchRev = useRef(0);
  const verdictRef = useRef<HTMLElement | null>(null);
  // Last chat platform & conversation this page loaded from; a non-chat tab in between does not reset it.
  const lastPlatform = useRef<Platform | null>(null);
  const lastConversation = useRef<string | null>(null);

  const sendTabAction = useCallback(async <T,>(action: ContentMessage): Promise<T | undefined> => {
    return (await browser.runtime.sendMessage({
      type: 'TAB_ACTION',
      action,
    } satisfies ExtMessage)) as T | undefined;
  }, []);

  const applyTabReply = useCallback(
    (reply: LatestMessageReply | undefined, allowSwitchBack: boolean) => {
      const chat = reply?.ok && canScan(settings, reply.platform) ? reply : null;
      if (allowSwitchBack && chat && onPlatformChange) {
        const platformSwitched = Boolean(lastPlatform.current && chat.platform !== lastPlatform.current);
        const conversationSwitched = Boolean(
          chat.conversationId && lastConversation.current && chat.conversationId !== lastConversation.current,
        );
        if (platformSwitched || conversationSwitched) {
          onPlatformChange(chat.platform);
          return;
        }
      }
      if (chat) {
        lastPlatform.current = chat.platform;
        if (chat.conversationId) lastConversation.current = chat.conversationId;
        if (chat.selectionMode) setSelectionMode(chat.selectionMode);
      }
      const message = chat?.hasMessage ? chat : null;
      setDetectedPlatform(chat?.platform ?? null);
      setHasDetectedMessage(!!message);
      setCollectedCount(message?.count ?? 0);
      setAllUnticked(Boolean(chat && !chat.hasMessage && chat.total));
      setText(message?.text ?? '');
      setTextTruncated(Boolean(message?.textTruncated));
      setOverLimit(chat?.overLimit ?? 0);
      setInputCut(false);
      setLinks(message?.links ?? []);
      setLinkIds(Object.fromEntries((message?.links ?? []).map((u, i) => [u, message?.linkIds?.[i] ?? ''])));
      const loadedImages = settings.analyzeImages ? message?.images ?? [] : [];
      setImages(loadedImages);
      setImageIds(loadedImages.map((_, i) => message?.imageIds?.[i] ?? ''));
      setResult(null);
      setErrorMsg(null);
      setFeedbackState('idle');
    },
    [settings, onPlatformChange],
  );

  const loadLatestFromTab = useCallback(async () => {
    const id = ++revision.current;
    setRefreshing(true);
    try {
      const reply = await sendTabAction<LatestMessageReply>({ type: 'GET_LATEST_MESSAGE' }).catch(() => undefined);
      if (id !== revision.current) return;
      applyTabReply(reply, true);
    } finally {
      if (id === revision.current) setRefreshing(false);
    }
  }, [sendTabAction, applyTabReply]);

  const handleSelectMode = async (mode: SelectionMode) => {
    const id = ++revision.current;
    const switchId = ++modeSwitchRev.current;
    setSelectionMode(mode);
    setSwitchingMode(true);
    try {
      const reply = await sendTabAction<LatestMessageReply>({ type: 'SET_SELECTION_MODE', mode }).catch(() => undefined);
      if (id !== revision.current) return;
      if (reply?.ok) {
        applyTabReply(reply, false);
      }
    } finally {
      if (switchId === modeSwitchRev.current) setSwitchingMode(false);
    }
  };

  // Tự động nạp khi mở trang, khi chuyển tab và khi có tin nhắn/ảnh mới xuất hiện trong khung chat
  useEffect(() => {
    void loadLatestFromTab();

    const onRuntimeMessage = (
      msg: LiveMessageUpdate,
      sender: { id?: string; tab?: { active?: boolean } },
    ) => {
      if (sender.id !== browser.runtime.id || !sender.tab?.active || !canScan(settings, msg?.platform)) return;
      if (msg.type === 'CONVERSATION_CHANGED') {
        if (onPlatformChange) onPlatformChange(msg.platform);
        else void loadLatestFromTab();
        return;
      }
      if (msg.type === 'LATEST_MESSAGE_UPDATED') {
        if (msg.conversationId && lastConversation.current && msg.conversationId !== lastConversation.current && onPlatformChange) {
          onPlatformChange(msg.platform);
          return;
        }
        void loadLatestFromTab();
      }
    };
    const onTabActivated = () => void loadLatestFromTab();
    const onTabUpdated = (_tabId: number, info: { status?: string; url?: string }) => {
      if (info.status === 'complete' || info.url) void loadLatestFromTab();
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
  }, [settings, loadLatestFromTab, onPlatformChange]);

  useEffect(() => {
    if (result) {
      verdictRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    }
  }, [result]);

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
      setFeedbackState('idle');
    }
  };

  /** Untick the source message on the chat page; the page then tells the panel to reload. */
  const untickOnPage = (id: string | undefined) => {
    if (id) void sendTabAction({ type: 'SET_MESSAGE_INCLUDED', id, included: false }).catch(() => undefined);
  };
  const removeLink = (target: string) => {
    revision.current++;
    setResult(null);
    setFeedbackState('idle');
    setLinks((prev) => prev.filter((u) => u !== target));
    untickOnPage(linkIds[target]);
  };
  const removeImage = (index: number) => {
    revision.current++;
    setResult(null);
    setFeedbackState('idle');
    setImages((prev) => prev.filter((_, i) => i !== index));
    setImageIds((prev) => prev.filter((_, i) => i !== index));
    untickOnPage(imageIds[index]);
  };

  const clearManualInput = () => {
    revision.current++;
    setText('');
    setTextTruncated(false);
    setInputCut(false);
    setLinks([]);
    setImages([]);
    setImageIds([]);
    setResult(null);
    setErrorMsg(null);
    setFeedbackState('idle');
  };

  const platform = detectedPlatform ?? PLATFORM_LIST.find((p) => settings.platforms[p.key])?.key;
  const activeImages = settings.analyzeImages ? images : [];
  const hasContent = Boolean(platform && (text.trim() || links.length || activeImages.length));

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
    setFeedbackState('idle');
    try {
      const payload = buildPayload({ platform, text, links, images: activeImages });
      if (!payload) return;
      const reply = (await browser.runtime.sendMessage({
        type: 'ANALYZE',
        payload,
      } satisfies ExtMessage)) as AnalyzeReply | undefined;

      if (id !== revision.current) return;
      if (!reply?.ok) {
        setErrorMsg('Chưa thể kiểm tra lúc này vì tạm mất kết nối với hệ thống. Bạn hãy thử bấm kiểm tra lại.');
        return;
      }
      setResult(reply.result);
      setResultHash(reply.contentHash ?? '');
      setResultPlatform(platform);
      setSentText(payload.text);
      setSentImages(payload.images);
      setResultCached(reply.cached);
      onChecked();
    } catch {
      setErrorMsg('Không thể gửi kiểm tra lúc này. Hãy kiểm tra mạng và thử lại.');
    } finally {
      setSending(false);
    }
  };

  const handleFeedback = async (userLabel: 'scam' | 'not_scam') => {
    if (!result || feedbackState === 'sending' || feedbackState === 'sent') return;
    setFeedbackState('sending');
    try {
      const reply = (await browser.runtime.sendMessage({
        type: 'FEEDBACK',
        payload: {
          request_id: result.request_id,
          user_label: userLabel,
          predicted_level: result.risk_level,
          content_hash: resultHash,
          text: settings.feedbackIncludeText ? sentText : null,
          platform: resultPlatform,
        },
      } satisfies ExtMessage)) as FeedbackReply | undefined;
      setFeedbackState(reply?.ok ? 'sent' : 'error');
    } catch {
      setFeedbackState('error');
    }
  };

  const verdict = result ? VERDICT_META[result.risk_level] : null;
  const topReasons = result
    ? result.reasons
        .map((r) => ({ key: `${r.code}-${r.message}`, text: cleanReasonText(r.message) }))
        .filter((r) => r.text.length > 0)
        .slice(0, 3)
    : [];

  return (
    <div className="animate-drawer-open mt-3 flex min-h-0 flex-1 flex-col gap-3">
      {/* Thanh trạng thái đọc tin nhắn cố định ở trên để luôn thấy ngay số tin thay đổi khi tick/bỏ tick */}
      <div
        className={`flex shrink-0 items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 text-[12.5px] shadow-soft ${
          detectedPlatform
            ? 'border-forest-leaf/30 bg-forest-mint/65 text-forest-deep'
            : 'border-forest-line bg-white text-forest-muted'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          {detectedPlatform ? (
            <>
              <PlatformIcon platform={detectedPlatform} size={22} />
              <div className="min-w-0">
                <div className="truncate font-semibold leading-snug text-forest-ink">
                  {selectionMode === 'custom'
                    ? `Đang chọn thủ công trên ${PLATFORM_NAME[detectedPlatform]}`
                    : hasDetectedMessage
                      ? `Đang đọc từ ${PLATFORM_NAME[detectedPlatform]}`
                      : `Đã kết nối ${PLATFORM_NAME[detectedPlatform]}`}
                </div>
                <div className="truncate text-[11.5px] text-forest-muted">
                  {selectionMode === 'custom'
                    ? hasDetectedMessage
                      ? `Đã chọn ${collectedCount}/${INITIAL_SCAN_LIMIT} tin nhắn`
                      : `Tick chấm tròn cạnh tin muốn kiểm tra (tối đa ${INITIAL_SCAN_LIMIT} tin, ${MAX_IMAGES} ảnh)`
                    : hasDetectedMessage
                      ? `Đã nạp ${collectedCount || 1} tin nhắn gần nhất`
                      : allUnticked
                        ? 'Bấm "Tin nhắn gần nhất" để nạp lại tin mới'
                        : 'Hãy mở một cuộc trò chuyện để tự động đọc tin'}
                </div>
              </div>
            </>
          ) : (
            <span className="leading-snug">
              Mở Zalo, Messenger, Instagram hoặc Discord — hoặc dán tin nhắn vào ô bên dưới.
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => void loadLatestFromTab()}
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11.5px] font-semibold text-forest-deep ring-1 ring-forest-line transition-colors hover:bg-forest-mint/50"
        >
          <RefreshIcon size={12} className={refreshing ? 'animate-spin' : ''} />
          <span>Cập nhật</span>
        </button>
      </div>

      {/* Vùng nội dung cuộn độc lập ở giữa để giữ cố định cả thanh trạng thái phía trên lẫn cụm 3 nút phía dưới */}
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-3">
        {/* Khu vực nội dung sẽ kiểm tra — nới rộng chiều cao để dễ đọc toàn bộ tin */}
        <section className={`ui-card flex flex-col gap-3 p-3.5 ${result ? 'shrink-0' : 'flex-1'}`}>
        <div className="flex flex-1 flex-col">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <label htmlFor="preview-text" className="text-[13px] font-bold text-forest-ink">
                Tin nhắn cần kiểm tra
              </label>
              {hasDetectedMessage && (
                <span className="tabular-nums rounded-full bg-forest-mint px-2 py-0.5 text-[11px] font-semibold text-forest-deep">
                  {collectedCount || 1} tin
                </span>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              {(text.length > 0 || images.length > 0 || links.length > 0) && (
                <button
                  type="button"
                  onClick={clearManualInput}
                  className="text-[12px] font-semibold text-forest-muted transition-colors hover:text-rose-600"
                >
                  Xóa
                </button>
              )}
            </div>
          </div>

          <div className="relative flex flex-1 flex-col">
          <textarea
            id="preview-text"
            rows={result ? 6 : 9}
            value={text}
            onPaste={(e) => void handlePaste(e)}
            onChange={(e) => {
              revision.current++;
              const chars = Array.from(e.target.value);
              setInputCut(chars.length > MAX_TEXT_LENGTH);
              setText(chars.slice(0, MAX_TEXT_LENGTH).join(''));
              setTextTruncated(false);
              setResult(null);
              setFeedbackState('idle');
            }}
            placeholder={
              selectionMode === 'custom'
                ? `Bấm chấm tròn cạnh tin nhắn trên khung chat để chọn (tối đa ${INITIAL_SCAN_LIMIT} tin hoặc ${MAX_IMAGES} ảnh). Bạn cũng có thể dán tin nhắn trực tiếp vào đây…`
                : 'Tin nhắn đến sẽ tự hiện ở đây. Bạn cũng có thể dán tin nhắn hoặc ảnh (Ctrl+V) để kiểm tra…'
            }
            aria-describedby="preview-text-count"
            className={`w-full flex-1 resize-none rounded-xl border border-forest-line bg-forest-paper/70 p-3 pb-7 text-[13.5px] leading-relaxed text-forest-ink placeholder:text-forest-muted/75 focus:border-forest-leaf focus:bg-white ${
              result ? 'min-h-[150px]' : images.length > 0 || links.length > 0 ? 'min-h-[180px]' : 'min-h-[240px]'
            }`}
          />
          {/* Bộ đếm ký tự ở góc dưới bên phải khung, luôn hiện; chuyển màu khi gần chạm giới hạn */}
          <span
            id="preview-text-count"
            data-testid="text-counter"
            aria-live="polite"
            className={`pointer-events-none absolute bottom-2 right-3 rounded-md bg-white/85 px-1.5 text-[11.5px] tabular-nums ${
              textLength >= MAX_TEXT_LENGTH
                ? 'font-semibold text-rose-600'
                : textLength >= Math.round(MAX_TEXT_LENGTH * 0.8)
                  ? 'font-semibold text-amber-600'
                  : 'text-forest-muted'
            }`}
          >
            {textLength}/{MAX_TEXT_LENGTH}
          </span>
          </div>

          {inputCut && (
            <p role="alert" className="mt-1.5 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[12px] font-semibold leading-snug text-rose-700">
              Nội dung vượt quá {MAX_TEXT_LENGTH} ký tự — phần sau ký tự thứ {MAX_TEXT_LENGTH} đã bị cắt bỏ.
            </p>
          )}

          {overLimit > 0 && (
            <p role="alert" className="mt-1.5 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[12px] font-semibold leading-snug text-rose-700">
              {overLimit} tin vượt quá {MAX_TEXT_LENGTH} ký tự nên không được chọn kiểm tra (vòng tròn đỏ có dấu “!” trên khung chat).
            </p>
          )}

          {textTruncated && (
            <p className="mt-1.5 text-[11.5px] leading-snug text-forest-muted">
              Đoạn chat quá dài. Chỉ {MAX_TEXT_LENGTH} ký tự cuối được nạp để kiểm tra — hãy bỏ chọn tin dài bên dưới nếu bạn muốn kiểm tra tin phía trên.
            </p>
          )}
        </div>

        {/* Hình ảnh đi kèm */}
        {images.length > 0 ? (
          <div>
            <div className="mb-1.5 flex items-center justify-between text-[12px] font-semibold text-forest-muted">
              <span className="inline-flex items-center gap-1.5">
                <ImageIcon size={14} className="text-forest-deep" />
                <span>Hình ảnh đi kèm ({images.length}/{MAX_IMAGES})</span>
              </span>
              {!settings.analyzeImages && (
                <span className="text-[11.5px] font-medium text-amber-800">Đang tắt đọc ảnh</span>
              )}
            </div>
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
                    className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-forest-ink/85 text-white transition-colors hover:bg-rose-600"
                  >
                    <CloseIcon size={11} strokeWidth={2.5} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          !settings.analyzeImages && (
            <p className="text-[12px] text-amber-800">
              Bạn đang tắt kiểm tra hình ảnh trong Cài đặt.
            </p>
          )
        )}

        {/* Đường link đi kèm */}
        {links.length > 0 && (
          <div>
            <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-forest-muted">
              <LinkIcon size={14} className="text-forest-deep" />
              <span>Đường link trong tin nhắn ({links.length})</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {links.map((u) => (
                <span
                  key={u}
                  title={u}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-forest-line bg-forest-mint/60 px-2.5 py-1 text-[12px] font-medium text-forest-deep"
                >
                  <span className="max-w-[220px] truncate">{shortLinkLabel(u)}</span>
                  <button
                    type="button"
                    aria-label={`Bỏ đường link ${u}`}
                    onClick={() => removeLink(u)}
                    className="text-forest-muted transition-colors hover:text-rose-600"
                  >
                    <CloseIcon size={12} strokeWidth={2.4} />
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}

        <p className="text-[11.5px] leading-snug text-forest-muted">
          Không gửi tên người gửi, ảnh đại diện hay thông tin cá nhân của bạn.
        </p>
      </section>

      {/* Kết quả & trạng thái chờ / lỗi hiển thị ngay phía trên thanh điều khiển dưới cùng khi có */}
      {sending && (
        <div
          aria-live="polite"
          className="ui-card animate-pulse space-y-2.5 p-4"
        >
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-full bg-forest-mint" />
            <div className="flex-1 space-y-1.5">
              <div className="h-3.5 w-2/3 rounded-full bg-forest-mint" />
              <div className="h-2.5 w-1/2 rounded-full bg-forest-surface" />
            </div>
          </div>
          <p className="text-[12.5px] text-forest-muted">
            Chú tê tê đang kiểm tra lời nhắn{activeImages.length > 0 ? ', hình ảnh' : ''} và các đường link…
          </p>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex flex-col gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-[13px] text-amber-950"
        >
          <div className="flex items-start gap-2">
            <AlertTriangleIcon size={17} className="mt-0.5 text-amber-600" />
            <p className="leading-snug">{errorMsg}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleSend()}
            className="self-start rounded-xl bg-white px-3 py-1.5 text-[12.5px] font-semibold text-amber-900 ring-1 ring-amber-300 transition-colors hover:bg-amber-100/60"
          >
            Thử kiểm tra lại
          </button>
        </div>
      )}

      {result && verdict && (
        <section
          ref={verdictRef}
          aria-live="polite"
          data-testid="verdict-card"
          className={`space-y-3 rounded-2xl border p-4 shadow-soft ${verdict.cardCls}`}
        >
          <div className="flex items-start gap-3">
            <span className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full shadow-sm ${verdict.iconBg}`}>
              {result.risk_level === 'safe' ? (
                <ShieldCheckIcon size={21} strokeWidth={2.1} />
              ) : result.risk_level === 'suspicious' ? (
                <AlertTriangleIcon size={20} strokeWidth={2.1} />
              ) : (
                <ShieldAlertIcon size={21} strokeWidth={2.1} />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[15.5px] font-bold leading-snug">{verdict.title}</h2>
              <p className="mt-0.5 text-[12.5px] opacity-90">{verdict.subtitle}</p>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[12px] font-semibold">
              <span>{verdict.meterLabel}</span>
              {result.category !== 'none' && (
                <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-[11.5px] text-forest-ink">
                  {CATEGORY_LABEL[result.category] ?? result.category}
                </span>
              )}
            </div>
            <div aria-hidden="true" className="grid grid-cols-3 gap-1.5">
              {[1, 2, 3].map((step) => (
                <span
                  key={step}
                  className={`h-1.5 rounded-full ${step <= verdict.meterCount ? verdict.meterFill : 'bg-black/10'}`}
                />
              ))}
            </div>
          </div>

          {topReasons.length > 0 && (
            <div className="space-y-1">
              <div className="text-[12px] font-bold">Vì sao có kết quả này?</div>
              <ul className="space-y-1 text-[13px] leading-snug">
                {topReasons.map((r) => (
                  <li key={r.key} className="flex items-start gap-2">
                    <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-70" />
                    <span>{r.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.advice && (
            <div className="rounded-xl bg-white/85 px-3 py-2.5 text-[12.5px] leading-relaxed text-forest-ink shadow-sm">
              <div className="font-bold text-forest-deep">{verdict.adviceTitle}</div>
              <p className="mt-0.5">{result.advice}</p>
            </div>
          )}
        </section>
      )}

      {result && <AnalysisReport result={result} images={sentImages} cached={resultCached} />}

      {result && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-forest-line bg-white/85 px-3.5 py-2.5 text-[12px]">
          {feedbackState === 'sent' ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-forest-deep">
              <CheckIcon size={15} />
              <span>Cảm ơn bạn đã góp ý giúp ScamShield chính xác hơn!</span>
            </span>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5 text-forest-muted">
                <FlagIcon size={14} />
                <span>{feedbackState === 'error' ? 'Gửi góp ý chưa thành công.' : 'Kết quả này chưa đúng?'}</span>
              </span>
              <button
                type="button"
                disabled={feedbackState === 'sending'}
                onClick={() => void handleFeedback(result.risk_level === 'safe' ? 'scam' : 'not_scam')}
                className="shrink-0 rounded-full border border-forest-line bg-forest-paper px-3 py-1 text-[12px] font-semibold text-forest-deep transition-colors hover:border-forest-leaf/40 hover:bg-forest-mint/60 disabled:opacity-60"
              >
                {feedbackState === 'sending'
                  ? 'Đang gửi…'
                  : result.risk_level === 'safe'
                    ? 'Báo là lừa đảo'
                    : 'Báo tin an toàn'}
              </button>
            </>
          )}
        </div>
      )}

      </div>

      {/* Cụm 3 nút cố định tuyệt đối ở đáy bảng bên, không bị đẩy hay nhảy kích thước khi cuộn */}
      <div className="flex shrink-0 flex-col gap-2 border-t border-forest-line/70 bg-forest-paper pt-2.5">
        <div role="group" aria-label="Chế độ chọn tin nhắn" className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={selectionMode === 'custom'}
            disabled={switchingMode}
            onClick={() => void handleSelectMode('custom')}
            className={`inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-2 text-[12.5px] font-semibold transition-all active:scale-[0.98] disabled:opacity-60 ${
              selectionMode === 'custom'
                ? 'border-forest-leaf bg-forest-mint text-forest-deep ring-1 ring-forest-leaf/30 shadow-soft'
                : 'border-forest-line bg-white text-forest-ink shadow-soft hover:border-forest-leaf/40 hover:bg-forest-paper'
            }`}
          >
            <CheckCircleIcon size={15} />
            <span>Tùy chọn</span>
          </button>

          <button
            type="button"
            aria-pressed={selectionMode === 'latest'}
            disabled={switchingMode}
            onClick={() => void handleSelectMode('latest')}
            className={`inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-2 text-[12.5px] font-semibold transition-all active:scale-[0.98] disabled:opacity-60 ${
              selectionMode === 'latest'
                ? 'border-forest-leaf bg-forest-mint text-forest-deep ring-1 ring-forest-leaf/30 shadow-soft'
                : 'border-forest-line bg-white text-forest-ink shadow-soft hover:border-forest-leaf/40 hover:bg-forest-paper'
            }`}
          >
            <ClockHistoryIcon size={15} />
            <span>Tin nhắn gần nhất</span>
          </button>
        </div>

        <button
          type="button"
          disabled={!hasContent || sending}
          onClick={() => void handleSend()}
          className="ui-btn-primary w-full"
        >
          <SearchChatIcon size={17} />
          <span>
            {sending
              ? activeImages.length > 0
                ? 'Đang kiểm tra tin nhắn và ảnh…'
                : 'Đang kiểm tra tin nhắn…'
              : 'Kiểm tra tin nhắn này'}
          </span>
        </button>
      </div>
    </div>
  );
}
