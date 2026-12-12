import { useEffect, useState } from 'react';
import {
  AlertTriangleIcon,
  CheckIcon,
  ChevronDownIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  SlidersIcon,
} from '@/components/Icons';
import { PangolinMascot } from '@/components/PangolinMascot';
import { PLATFORM_LIST, PlatformIcon } from '@/components/PlatformIcons';
import { DEFAULT_SERVER_URL } from '@/lib/constants';
import { isValidServerUrl } from '@/lib/serverUrl';
import { getSettings, onSettingsChanged, saveSettings, type Settings } from '@/lib/settings';

export default function App() {
  const [s, setS] = useState<Settings | null>(null);
  const [serverDraft, setServerDraft] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    void getSettings().then((loaded) => {
      setS(loaded);
      setServerDraft(loaded.serverUrl);
    });
    return onSettingsChanged((next) => {
      setS(next);
      setServerDraft(next.serverUrl);
    });
  }, []);

  if (!s) return null;
  const update = async (patch: Partial<Settings>) => setS(await saveSettings(patch));
  const serverUrlValid = isValidServerUrl(serverDraft);

  const handleSaveServer = async () => {
    if (!serverUrlValid || serverDraft === s.serverUrl) return;
    await update({ serverUrl: serverDraft });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <main className="mx-auto max-w-2xl px-5 py-8 text-[15px] text-forest-ink">
      {/* Đầu trang thân thiện với linh vật tê tê */}
      <header className="flex flex-col items-start gap-4 rounded-3xl bg-gradient-to-br from-forest-leaf to-forest-deep p-6 text-white shadow-soft-green sm:flex-row sm:items-center">
        <div className="shrink-0">
          <PangolinMascot mood={s.consentGiven ? (s.enabled ? 'happy' : 'sleep') : 'alert'} size={84} />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-[26px]">Cài đặt ScamShield</h1>
          <p className="mt-1 max-w-[58ch] text-[14.5px] leading-relaxed text-emerald-50">
            Trợ lý giúp bạn phát hiện sớm tin nhắn, hình ảnh và đường link có dấu hiệu lừa đảo trên các trang trò chuyện.
          </p>
        </div>
      </header>

      {/* Quyền riêng tư đặt trên cùng để người dùng yên tâm sử dụng */}
      <section className="ui-card mt-6 overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-forest-line bg-forest-surface/80 px-6 py-4">
          <h2 className="text-[16.5px] font-bold text-forest-ink">Quyền riêng tư &amp; Cách hoạt động</h2>
          <a
            href={browser.runtime.getURL('/privacy.html')}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[13px] font-semibold text-forest-deep underline hover:text-forest-leaf"
          >
            Xem chi tiết
          </a>
        </div>
        <div className="p-6">
          <ul className="max-w-[65ch] space-y-3 text-[14.5px] leading-relaxed text-forest-ink">
            <PrivacyPoint>
              Chỉ đọc <strong>tin nhắn người khác gửi cho bạn</strong> trên các ứng dụng trò chuyện mà bạn cho phép.
            </PrivacyPoint>
            <PrivacyPoint>
              Tin nhắn được gửi tới hệ thống ScamShield để kiểm tra dấu hiệu lừa đảo và trả kết quả ngay cho bạn.
            </PrivacyPoint>
            <PrivacyPoint>
              Hệ thống <strong>không lưu</strong> nội dung tin nhắn, không lấy tên, ảnh đại diện hay danh bạ của bạn.
            </PrivacyPoint>
            <PrivacyPoint>
              Bạn có thể tạm tắt bảo vệ hoặc tắt riêng từng ứng dụng bất kỳ lúc nào.
            </PrivacyPoint>
          </ul>

          <label
            className={`mt-5 flex cursor-pointer items-center gap-3 rounded-2xl border p-4 font-semibold transition-colors ${
              s.consentGiven
                ? 'border-forest-leaf/35 bg-forest-mint/70 text-forest-deep'
                : 'border-amber-300 bg-amber-50 text-forest-ink hover:bg-amber-100/70'
            }`}
          >
            <input
              type="checkbox"
              className="h-5 w-5 shrink-0 cursor-pointer rounded accent-forest-leaf"
              checked={s.consentGiven}
              onChange={(e) =>
                void update(
                  e.target.checked ? { consentGiven: true } : { consentGiven: false, enabled: false },
                )
              }
            />
            <span className="leading-snug">
              {s.consentGiven
                ? 'Bạn đã đồng ý chính sách quyền riêng tư của ScamShield'
                : 'Tôi đã đọc và đồng ý chính sách quyền riêng tư để sử dụng ScamShield'}
            </span>
          </label>
        </div>
      </section>

      {/* Tùy chọn bảo vệ dễ hiểu */}
      <section className={`ui-card mt-6 overflow-hidden ${!s.consentGiven ? 'opacity-65' : ''}`}>
        <div className="flex items-center justify-between gap-2 border-b border-forest-line bg-forest-surface/80 px-6 py-4">
          <h2 className="text-[16.5px] font-bold text-forest-ink">Tùy chọn bảo vệ</h2>
          {!s.consentGiven && (
            <span className="rounded-full bg-amber-100 px-3 py-0.5 text-[12px] font-semibold text-amber-900">
              Cần đồng ý ở trên
            </span>
          )}
        </div>

        <fieldset disabled={!s.consentGiven} className="space-y-6 p-6 disabled:cursor-not-allowed">
          {/* Chọn nền tảng bảo vệ */}
          <div>
            <h3 className="text-[14px] font-bold text-forest-ink">Ứng dụng trò chuyện được bảo vệ</h3>
            <p className="mt-0.5 text-[13px] text-forest-muted">
              Bật những ứng dụng bạn thường dùng để ScamShield tự động hỗ trợ khi mở trò chuyện.
            </p>
            <ul className="mt-3 divide-y divide-forest-line/80 rounded-2xl border border-forest-line bg-forest-paper/55 px-4">
              {PLATFORM_LIST.map((p) => {
                const isOn = s.platforms[p.key];
                return (
                  <li key={p.key} className="flex items-center justify-between gap-3 py-3">
                    <div className="flex items-center gap-3">
                      <PlatformIcon platform={p.key} size={28} />
                      <div>
                        <div className="text-[14.5px] font-semibold text-forest-ink">{p.label}</div>
                        <div className="text-[12.5px] text-forest-muted">{p.desc}</div>
                      </div>
                    </div>
                    <Switch
                      label={`Bảo vệ ${p.label}`}
                      checked={isOn}
                      onChange={(v) => void update({ platforms: { ...s.platforms, [p.key]: v } })}
                    />
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Tùy chọn kiểm tra ảnh và góp ý */}
          <div className="divide-y divide-forest-line/80 rounded-2xl border border-forest-line bg-forest-paper/55 px-4">
            <ToggleRow
              label="Kiểm tra hình ảnh và mã QR"
              hint="Tự động đọc chữ và kiểm tra đường link ẩn trong ảnh người khác gửi."
              checked={s.analyzeImages}
              onChange={(v) => void update({ analyzeImages: v })}
            />
            <ToggleRow
              label="Gửi kèm nội dung tin khi bấm góp ý kết quả sai"
              hint="Chỉ lưu lại tin nhắn khi chính bạn chủ động báo kết quả chưa đúng, giúp cải thiện độ chính xác."
              checked={s.feedbackIncludeText}
              onChange={(v) => void update({ feedbackIncludeText: v })}
            />
          </div>
        </fieldset>
      </section>

      {/* Giải thích 3 mức kết quả dễ nhớ cho mọi lứa tuổi */}
      <section className="ui-card mt-6 overflow-hidden">
        <div className="border-b border-forest-line bg-forest-surface/80 px-6 py-4">
          <h2 className="text-[16.5px] font-bold text-forest-ink">Ý nghĩa 3 mức kết quả kiểm tra</h2>
        </div>
        <ul className="divide-y divide-forest-line/75 px-6 py-2">
          <li className="flex flex-col gap-1.5 py-3.5 sm:flex-row sm:items-center sm:gap-4">
            <span className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full bg-forest-mint px-3 py-1 text-[13px] font-bold text-forest-deep ring-1 ring-forest-leaf/30">
              <ShieldCheckIcon size={15} />
              <span>An toàn</span>
            </span>
            <span className="text-[13.5px] text-forest-muted">
              Chưa thấy dấu hiệu lừa đảo. Vẫn nên cẩn thận khi có yêu cầu chuyển tiền.
            </span>
          </li>
          <li className="flex flex-col gap-1.5 py-3.5 sm:flex-row sm:items-center sm:gap-4">
            <span className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-[13px] font-bold text-amber-900 ring-1 ring-amber-300">
              <AlertTriangleIcon size={15} />
              <span>Cần cảnh giác</span>
            </span>
            <span className="text-[13.5px] text-forest-muted">
              Có dấu hiệu đáng ngờ. Hãy kiểm chứng lại bằng cách gọi trực tiếp cho người gửi.
            </span>
          </li>
          <li className="flex flex-col gap-1.5 py-3.5 sm:flex-row sm:items-center sm:gap-4">
            <span className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full bg-rose-100 px-3 py-1 text-[13px] font-bold text-rose-800 ring-1 ring-rose-300">
              <ShieldAlertIcon size={15} />
              <span>Nguy hiểm</span>
            </span>
            <span className="text-[13.5px] text-forest-muted">
              Khả năng cao là lừa đảo. Không bấm link, không đọc mã OTP và không chuyển tiền.
            </span>
          </li>
        </ul>
      </section>

      {/* Cài đặt nâng cao thu gọn để người dùng phổ thông không bị rối hoặc lỡ sửa nhầm */}
      <details className="ui-card group mt-6 overflow-hidden">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-6 py-4 text-[14.5px] font-semibold text-forest-muted transition-colors hover:bg-forest-surface/60 hover:text-forest-ink">
          <span className="inline-flex items-center gap-2">
            <SlidersIcon size={16} />
            <span>Cài đặt nâng cao (dành cho kỹ thuật)</span>
          </span>
          <ChevronDownIcon size={16} className="transition-transform duration-150 group-open:rotate-180" />
        </summary>

        <div className="space-y-4 border-t border-forest-line p-6">
          <p className="text-[13px] leading-relaxed text-forest-muted">
            Bạn không cần thay đổi mục này khi sử dụng bình thường. Chỉ chỉnh sửa khi quản trị viên hoặc nhóm phát triển cung cấp địa chỉ máy chủ mới.
          </p>

          <label className="block">
            <span className="text-[13.5px] font-semibold text-forest-ink">Địa chỉ máy chủ phân tích</span>
            <input
              type="url"
              className={`mt-1.5 w-full rounded-xl border bg-white px-3.5 py-2.5 text-[14px] text-forest-ink shadow-sm transition-colors ${
                serverUrlValid ? 'border-forest-line focus:border-forest-leaf' : 'border-rose-400 focus:border-rose-500'
              }`}
              value={serverDraft}
              onChange={(e) => {
                setSavedNotice(false);
                setServerDraft(e.target.value.trim());
              }}
            />
            {!serverUrlValid && (
              <span className="mt-1.5 block text-[12.5px] font-medium text-rose-600">
                Địa chỉ cần bắt đầu bằng https:// (hoặc http://localhost khi chạy trên máy cá nhân).
              </span>
            )}
          </label>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              className="ui-btn-secondary border-forest-leaf/35 bg-forest-mint/50 text-forest-deep disabled:cursor-not-allowed disabled:opacity-55"
              disabled={!serverUrlValid || serverDraft === s.serverUrl}
              onClick={() => void handleSaveServer()}
            >
              {savedNotice ? 'Đã lưu địa chỉ' : 'Lưu địa chỉ'}
            </button>

            {s.serverUrl !== DEFAULT_SERVER_URL && (
              <button
                type="button"
                className="ui-btn-secondary text-forest-muted"
                onClick={() => {
                  setServerDraft(DEFAULT_SERVER_URL);
                  void update({ serverUrl: DEFAULT_SERVER_URL });
                }}
              >
                Khôi phục mặc định
              </button>
            )}
          </div>
        </div>
      </details>
    </main>
  );
}

function PrivacyPoint({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-forest-mint text-forest-deep">
        <CheckIcon size={13} strokeWidth={2.5} />
      </span>
      <span>{children}</span>
    </li>
  );
}

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
        checked ? 'bg-forest-leaf' : 'bg-slate-200'
      }`}
    >
      <span
        className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
          checked ? 'translate-x-[22px]' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}

function ToggleRow(p: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5">
      <div>
        <div className="text-[14.5px] font-semibold text-forest-ink">{p.label}</div>
        <div className="mt-0.5 text-[13px] leading-snug text-forest-muted">{p.hint}</div>
      </div>
      <Switch label={p.label} checked={p.checked} onChange={p.onChange} />
    </div>
  );
}
