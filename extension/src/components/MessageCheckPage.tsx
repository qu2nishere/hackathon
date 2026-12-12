import { useCallback, useEffect, useState } from 'react';
import { PLATFORM_LIST, PlatformIcon } from '@/components/PlatformIcons';
import { CATEGORY_LABEL, CLIENT_VERSION, MAX_LINKS, MAX_TEXT_LENGTH } from '@/lib/constants';
import { sha256 } from '@/lib/hash';
import type { AnalyzeReply, ContentMessage, ExtMessage, LatestMessageReply } from '@/lib/messages';
import type { Settings } from '@/lib/settings';
import type { AnalyzeRequest, AnalyzeResponse, ImagePayload, Platform } from '@/lib/types';

interface MessageCheckPageProps {
  settings: Settings;
  onRequireConsent: () => void;
  onChecked: () => void;
}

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

/** Trang 2 của Popup: hiển thị thông tin tin nhắn (tự lấy từ khung chat hoặc nhập tay) và nút gửi kiểm tra. */
export function MessageCheckPage({ settings, onRequireConsent, onChecked }: MessageCheckPageProps) {
  const [platform, setPlatform] = useState<Platform>('zalo');
  const [text, setText] = useState('');
  const [links, setLinks] = useState<string[]>([]);
  const [linkInput, setLinkInput] = useState('');
  const [images, setImages] = useState<ImagePayload[]>([]);
  const [sourceNote, setSourceNote] = useState<string>('');
  const [loadingTab, setLoadingTab] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<AnalyzeResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadLatestFromTab = useCallback(async () => {
    setLoadingTab(true);
    setErrorMsg(null);
    try {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) {
        setSourceNote('Dán hoặc nhập nội dung tin nhắn bạn muốn kiểm tra.');
        return;
      }
      const reply = (await browser.tabs.sendMessage(tab.id, {
        type: 'GET_LATEST_MESSAGE',
      } satisfies ContentMessage)) as LatestMessageReply | undefined;

      if (reply?.ok) {
        setPlatform(reply.platform);
        setText(reply.text);
        setLinks(reply.links);
        setImages(reply.images);
        setResult(null);
        setSourceNote('Đã lấy tin nhắn gần nhất từ cuộc trò chuyện đang mở.');
      } else {
        setSourceNote('Không thấy tin nhắn mới trên trang này — bạn có thể dán nội dung bên dưới.');
      }
    } catch {
      setSourceNote('Bạn có thể dán tin nhắn cần kiểm tra từ bất kỳ ứng dụng nào.');
    } finally {
      setLoadingTab(false);
    }
  }, []);

  useEffect(() => {
    void loadLatestFromTab();
  }, [loadLatestFromTab]);

  const addLink = () => {
    const clean = linkInput.trim();
    if (!clean || links.length >= MAX_LINKS) return;
    if (!links.includes(clean)) setLinks((prev) => [...prev, clean]);
    setLinkInput('');
  };

  const removeLink = (target: string) => setLinks((prev) => prev.filter((u) => u !== target));
  const removeImage = (index: number) => setImages((prev) => prev.filter((_, i) => i !== index));

  const trimmedText = text.trim();
  const hasContent = Boolean(trimmedText || links.length || images.length);

  const handleSend = async () => {
    if (!settings.consentGiven) {
      onRequireConsent();
      return;
    }
    if (!hasContent || sending) return;

    setSending(true);
    setErrorMsg(null);
    setResult(null);
    try {
      const payload: AnalyzeRequest = {
        platform,
        text: trimmedText.slice(0, MAX_TEXT_LENGTH),
        links,
        images: settings.analyzeImages ? images : [],
        lang: 'vi',
        client: {
          version: CLIENT_VERSION,
          mode: settings.mode,
          prefilter_score: 1,
        },
      };
      const cacheKey = await sha256(
        `${payload.text}|${payload.links.join(',')}|${payload.images.map((i) => i.data.length + i.data.slice(0, 64)).join(',')}`,
      );
      const reply = (await browser.runtime.sendMessage({
        type: 'ANALYZE',
        payload,
        cacheKey,
      } satisfies ExtMessage)) as AnalyzeReply | undefined;

      if (!reply?.ok) {
        setErrorMsg('Hiện chưa kết nối được với hệ thống phân tích. Vui lòng thử lại sau.');
        return;
      }
      setResult(reply.result);
      onChecked();
    } catch {
      setErrorMsg('Không thể gửi kiểm tra lúc này. Vui lòng thử lại sau.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="animate-drawer-open mt-3 flex flex-1 flex-col gap-2.5">
      {/* Khối thông tin tin nhắn sẽ gửi */}
      <section className="ui-card flex flex-col gap-2.5 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-bold text-forest-ink">Thông tin tin nhắn</span>
          <button
            type="button"
            disabled={loadingTab}
            onClick={() => void loadLatestFromTab()}
            className="rounded-lg border border-forest-line bg-forest-paper px-2.5 py-1 text-[11.5px] font-semibold text-forest-deep transition-colors hover:bg-forest-mint disabled:opacity-50"
          >
            {loadingTab ? 'Đang lấy…' : 'Lấy tin từ khung chat'}
          </button>
        </div>

        {/* Chọn nền tảng */}
        <div className="flex items-center gap-1.5" role="group" aria-label="Nền tảng tin nhắn">
          {PLATFORM_LIST.map((p) => {
            const selected = platform === p.key;
            return (
              <button
                key={p.key}
                type="button"
                aria-pressed={selected}
                onClick={() => setPlatform(p.key)}
                className={`flex flex-1 items-center justify-center gap-1 rounded-xl border py-1.5 text-[11.5px] font-semibold transition-colors ${
                  selected
                    ? 'border-forest-leaf bg-forest-mint text-forest-deep'
                    : 'border-forest-line bg-white text-forest-muted hover:bg-forest-paper'
                }`}
              >
                <PlatformIcon platform={p.key} size={16} />
                <span className="truncate">{p.label}</span>
              </button>
            );
          })}
        </div>

        {sourceNote && <p className="text-[11.5px] leading-snug text-forest-muted">{sourceNote}</p>}

        {/* Nội dung văn bản */}
        <div>
          <div className="mb-1 flex items-center justify-between text-[12px] font-semibold text-forest-muted">
            <label htmlFor="preview-text">Nội dung văn bản</label>
            <span className="text-[11px] font-normal">
              {text.length}/{MAX_TEXT_LENGTH}
            </span>
          </div>
          <textarea
            id="preview-text"
            rows={4}
            maxLength={MAX_TEXT_LENGTH}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setResult(null);
            }}
            placeholder="Dán nội dung tin nhắn cần kiểm tra tại đây…"
            className="w-full resize-none rounded-xl border border-forest-line bg-forest-paper/60 p-2.5 text-[13px] leading-relaxed text-forest-ink placeholder:text-forest-muted/60 focus:border-forest-leaf focus:bg-white"
          />
        </div>

        {/* Đường link đính kèm */}
        <div>
          <div className="mb-1 text-[12px] font-semibold text-forest-muted">
            Đường link đi kèm ({links.length}/{MAX_LINKS})
          </div>
          {links.length > 0 && (
            <div className="mb-1.5 flex flex-wrap gap-1.5">
              {links.map((u) => (
                <span
                  key={u}
                  className="inline-flex max-w-full items-center gap-1 rounded-full border border-forest-line bg-forest-mint/60 px-2.5 py-0.5 text-[11.5px] font-medium text-forest-deep"
                >
                  <span className="max-w-[230px] truncate">{u}</span>
                  <button
                    type="button"
                    aria-label={`Xóa đường link ${u}`}
                    onClick={() => removeLink(u)}
                    className="ml-0.5 text-forest-muted hover:text-rose-600"
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
          )}
          {links.length < MAX_LINKS && (
            <div className="flex gap-1.5">
              <input
                type="text"
                value={linkInput}
                onChange={(e) => setLinkInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addLink();
                  }
                }}
                placeholder="Thêm đường link nếu có…"
                className="flex-1 rounded-xl border border-forest-line bg-white px-2.5 py-1.5 text-[12.5px] text-forest-ink placeholder:text-forest-muted/60 focus:border-forest-leaf"
              />
              <button
                type="button"
                onClick={addLink}
                disabled={!linkInput.trim()}
                className="rounded-xl border border-forest-line bg-forest-paper px-3 py-1.5 text-[12px] font-semibold text-forest-deep hover:bg-forest-mint disabled:opacity-45"
              >
                Thêm
              </button>
            </div>
          )}
        </div>

        {/* Hình ảnh đính kèm (nếu lấy được từ tin nhắn) */}
        {images.length > 0 && (
          <div>
            <div className="mb-1 text-[12px] font-semibold text-forest-muted">
              Hình ảnh đính kèm ({images.length})
            </div>
            <div className="flex gap-2">
              {images.map((img, idx) => (
                <div key={idx} className="relative h-12 w-12 overflow-hidden rounded-lg border border-forest-line">
                  <img
                    src={`data:${img.mime};base64,${img.data}`}
                    alt={`Ảnh đính kèm ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    aria-label={`Bỏ ảnh ${idx + 1}`}
                    onClick={() => removeImage(idx)}
                    className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-forest-ink/75 text-[10px] text-white"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <p className="text-[11px] leading-snug text-forest-muted">
          Không gửi tên người gửi, ảnh đại diện hay mã cuộc trò chuyện.
        </p>
      </section>

      {/* Nút gửi kiểm tra */}
      <button
        type="button"
        disabled={!hasContent || sending}
        onClick={() => void handleSend()}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-forest-leaf px-4 py-2.5 text-[14px] font-semibold text-white shadow-soft-green transition-all hover:bg-forest-deep active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
      >
        {sending ? 'Đang gửi kiểm tra…' : 'Gửi kiểm tra'}
      </button>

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
    </div>
  );
}
