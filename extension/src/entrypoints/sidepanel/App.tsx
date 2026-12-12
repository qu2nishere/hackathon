import { INITIAL_SCAN_LIMIT } from '@/lib/constants';
import { useCallback, useEffect, useState } from 'react';
import { MessageCheckPage } from '@/components/MessageCheckPage';
import { PangolinShieldButton } from '@/components/PangolinShieldButton';
import { PLATFORM_LIST, PlatformIcon } from '@/components/PlatformIcons';
import type { HealthReply } from '@/lib/messages';
import { getSettings, onSettingsChanged, saveSettings, type Settings } from '@/lib/settings';
import { getStats, onStatsChanged, type Stats } from '@/lib/stats';

type PanelPage = 'shield' | 'check';

export default function App() {
  const [s, setS] = useState<Settings | null>(null);
  const [stats, setStats] = useState<Stats>({ checked: 0, warned: 0 });
  const [online, setOnline] = useState<boolean | null>(null);
  const [page, setPage] = useState<PanelPage>('shield');
  const [appsOpen, setAppsOpen] = useState(false);
  const [consentWarning, setConsentWarning] = useState(false);
  const [nudgeKey, setNudgeKey] = useState(0);

  const refreshStats = () => void getStats().then(setStats);
  // Switching to another chat platform's tab: back to "Bảo vệ" instead of loading its messages straight away.
  const goToShield = useCallback(() => setPage('shield'), []);

  useEffect(() => {
    void getSettings().then(setS);
    refreshStats();
    const unsubSettings = onSettingsChanged(setS);
    const unsubStats = onStatsChanged(setStats);
    void browser.runtime
      .sendMessage({ type: 'HEALTH' })
      .then((r: HealthReply) => setOnline(r.ok && r.health.status === 'ok'))
      .catch(() => setOnline(false));
    return () => {
      unsubSettings();
      unsubStats();
    };
  }, []);

  if (!s) return null;
  const update = async (patch: Partial<Settings>) => setS(await saveSettings(patch));
  const activePlatforms = PLATFORM_LIST.filter((p) => s.platforms[p.key]);
  const isProtecting = s.consentGiven && s.enabled;

  const promptConsent = () => {
    setPage('shield');
    setConsentWarning(true);
    setNudgeKey((k) => k + 1);
  };

  const handleToggleProtection = () => {
    if (!s.consentGiven) {
      promptConsent();
      return;
    }
    void update({ enabled: !s.enabled });
  };

  const handleOpenApps = () => {
    if (!s.consentGiven) {
      promptConsent();
      return;
    }
    setAppsOpen(true);
  };

  const handleConsentChange = (checked: boolean) => {
    if (checked) {
      setConsentWarning(false);
      void update({ consentGiven: true });
    } else {
      setAppsOpen(false);
      void update({ consentGiven: false, enabled: false });
    }
  };

  return (
    <main className="flex min-h-screen w-full flex-col bg-forest-paper px-4 pb-4 pt-3.5 text-[14px] text-forest-ink">
      <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col">
        {/* Thanh trên: tên ứng dụng bên trái · Cài đặt & Đóng ở góc phải */}
        <header className="flex items-center justify-between">
          <div
            title={online ? 'Hệ thống phân tích đang sẵn sàng' : 'Hệ thống phân tích tạm chưa phản hồi'}
            className="inline-flex items-center gap-2 rounded-full border border-forest-line bg-white px-3 py-1.5 text-[13px] font-semibold text-forest-ink shadow-soft"
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                online === null ? 'bg-slate-300' : online ? 'bg-forest-leaf' : 'bg-rose-500'
              }`}
            />
            <span>ScamShield</span>
          </div>

          <div className="flex items-center gap-2">
            {/* Nút cài đặt (bên trái nút đóng) */}
            <button
              type="button"
              aria-label="Mở cài đặt"
              title="Cài đặt"
              onClick={() => void browser.runtime.openOptionsPage()}
              className="ui-pill-btn h-9 w-9 p-0 text-forest-muted hover:text-forest-deep"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2" />
                <path
                  d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>

            {/* Nút đóng bảng bên (ngoài cùng bên phải) */}
            <button
              type="button"
              aria-label="Đóng bảng bên"
              title="Đóng"
              onClick={() => window.close()}
              className="ui-pill-btn h-9 w-9 p-0 text-forest-muted hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M6 6L18 18M18 6L6 18"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>
        </header>

        {/* Bộ chuyển 2 trang: Bảo vệ (bật/tắt) · Kiểm tra tin (xem thông tin & gửi) */}
        <nav
          aria-label="Chọn trang"
          className="mt-3 grid grid-cols-2 gap-1 rounded-2xl border border-forest-line bg-white p-1 shadow-soft"
        >
          <button
            type="button"
            aria-current={page === 'shield' ? 'page' : undefined}
            onClick={() => setPage('shield')}
            className={`rounded-xl py-1.5 text-[13px] font-semibold transition-colors ${
              page === 'shield'
                ? 'bg-forest-leaf text-white shadow-sm'
                : 'text-forest-muted hover:bg-forest-paper hover:text-forest-ink'
            }`}
          >
            Bảo vệ
          </button>
          <button
            type="button"
            aria-current={page === 'check' ? 'page' : undefined}
            onClick={() => s.consentGiven ? setPage('check') : promptConsent()}
            className={`rounded-xl py-1.5 text-[13px] font-semibold transition-colors ${
              page === 'check'
                ? 'bg-forest-leaf text-white shadow-sm'
                : 'text-forest-muted hover:bg-forest-paper hover:text-forest-ink'
            }`}
          >
            Kiểm tra tin
          </button>
        </nav>

        {page === 'check' && (!isProtecting || !activePlatforms.length) ? (
          <div className="ui-card mt-3 p-4 text-sm text-forest-ink">
            <p>Hãy bật bảo vệ và chọn nền tảng để kiểm tra tin nhắn.</p>
            <button className="ui-pill-btn mt-3" onClick={() => setPage('shield')}>Về trang Bảo vệ</button>
          </div>
        ) : page === 'check' ? (
          <MessageCheckPage
            key={JSON.stringify(s)}
            settings={s}
            onRequireConsent={promptConsent}
            onChecked={refreshStats}
            onPlatformChange={goToShield}
          />
        ) : (
          <div className="flex flex-1 flex-col justify-between pt-5">
            <div>
              {/* Trạng thái đang bật / tắt ngay phía trên linh vật tê tê */}
              <div className="flex flex-col items-center">
                <span
                  className={`inline-flex items-center gap-2 rounded-full px-4 py-1 text-[13.5px] font-semibold transition-colors ${
                    !s.consentGiven
                      ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-300'
                      : isProtecting
                        ? 'bg-forest-mint text-forest-deep ring-1 ring-forest-leaf/30'
                        : 'bg-slate-200/80 text-slate-600 ring-1 ring-slate-300/80'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 rounded-full ${
                      !s.consentGiven ? 'bg-amber-500' : isProtecting ? 'bg-forest-leaf' : 'bg-slate-400'
                    }`}
                  />
                  {!s.consentGiven
                    ? 'Cần đồng ý điều khoản để bật'
                    : isProtecting
                      ? 'Đang bật bảo vệ'
                      : 'Đang tắt bảo vệ'}
                </span>

                {/* Nút tròn linh vật tê tê chính giữa */}
                <div className="mt-4">
                  <PangolinShieldButton
                    active={isProtecting}
                    locked={!s.consentGiven}
                    onToggle={handleToggleProtection}
                  />
                </div>
              </div>

              {/* Khu vực chọn ứng dụng (nhấn vào để mở rộng chiếm phần dưới) */}
              <div className="mt-5">
                {appsOpen && s.consentGiven ? (
                  <section className="ui-card animate-drawer-open overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setAppsOpen(false)}
                      className="flex w-full items-center justify-between border-b border-forest-line bg-forest-mint/60 px-4 py-2.5 text-left transition-colors hover:bg-forest-mint"
                    >
                      <span className="text-[13.5px] font-semibold text-forest-ink">
                        Ứng dụng bảo vệ ({activePlatforms.length}/4)
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[12px] font-semibold text-forest-deep shadow-sm ring-1 ring-forest-line">
                        Thu gọn
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <path
                            d="M18 15L12 9L6 15"
                            stroke="currentColor"
                            strokeWidth="2.4"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </span>
                    </button>

                    <ul className="divide-y divide-forest-line/70 px-3.5 py-1">
                      {PLATFORM_LIST.map((p) => {
                        const isOn = s.platforms[p.key];
                        return (
                          <li key={p.key} className="flex items-center justify-between py-2.5">
                            <div className="flex items-center gap-3">
                              <PlatformIcon platform={p.key} size={30} />
                              <div>
                                <div className="text-[14px] font-semibold leading-tight text-forest-ink">
                                  {p.label}
                                </div>
                                <div className="text-[12px] text-forest-muted">{p.desc}</div>
                              </div>
                            </div>

                            <button
                              type="button"
                              role="switch"
                              aria-checked={isOn}
                              aria-label={`Bảo vệ ${p.label}`}
                              onClick={() => void update({ platforms: { ...s.platforms, [p.key]: !isOn } })}
                              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                                isOn ? 'bg-forest-leaf' : 'bg-slate-200'
                              }`}
                            >
                              <span
                                className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                                  isOn ? 'translate-x-[22px]' : 'translate-x-0.5'
                                }`}
                              />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ) : (
                  <>
                    {/* Thanh pill icon các ứng dụng đang bảo vệ */}
                    <div className="flex justify-center">
                      <button
                        type="button"
                        aria-expanded={appsOpen}
                        aria-disabled={!s.consentGiven}
                        aria-label="Chọn ứng dụng được bảo vệ"
                        onClick={handleOpenApps}
                        className={`ui-pill-btn min-w-[184px] px-4 py-2 ${
                          !s.consentGiven
                            ? 'cursor-not-allowed opacity-55 hover:border-forest-line hover:bg-white'
                            : ''
                        }`}
                      >
                        {activePlatforms.length > 0 ? (
                          <span className="flex items-center gap-2.5">
                            {activePlatforms.map((p) => (
                              <PlatformIcon key={p.key} platform={p.key} size={24} />
                            ))}
                          </span>
                        ) : (
                          <span className="text-[13px] font-medium text-forest-muted">Chưa chọn ứng dụng</span>
                        )}
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          aria-hidden="true"
                          className="ml-0.5 text-forest-muted"
                        >
                          <path
                            d="M6 9L12 15L18 9"
                            stroke="currentColor"
                            strokeWidth="2.4"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </button>
                    </div>

                    {/* Thống kê 2 cột tách bằng đường kẻ giữa */}
                    <section
                      aria-label="Thống kê phiên"
                      className={`mt-6 grid grid-cols-[1fr_auto_1fr] items-center py-2 text-center transition-opacity ${
                        !s.consentGiven ? 'opacity-55' : ''
                      }`}
                    >
                      <div className="px-2">
                        <div className="text-[30px] font-bold leading-none tracking-tight text-forest-deep">
                          {stats.checked}
                        </div>
                        <div className="mt-1.5 text-[13px] font-medium text-forest-muted">Đã kiểm tra</div>
                      </div>

                      <div aria-hidden="true" className="h-11 w-px bg-forest-line" />

                      <div className="px-2">
                        <div className="text-[30px] font-bold leading-none tracking-tight text-rose-600">
                          {stats.warned}
                        </div>
                        <div className="mt-1.5 text-[13px] font-medium text-forest-muted">Đã cảnh báo</div>
                      </div>
                    </section>
                  </>
                )}
              </div>
            </div>

            {/* Thanh bo tròn dưới cùng: đồng ý điều khoản bảo mật & quyền riêng tư */}
            {!(appsOpen && s.consentGiven) && (
              <div className="mt-6">
                {!s.consentGiven && (
                  <p className="mb-2 text-[13px] leading-relaxed text-forest-ink">
                    Khi bật bảo vệ, mọi tin nhắn đến trên các trang đã bật sẽ được gửi tới máy chủ ScamShield để phân tích.
                    Khi mở trò chuyện, tiện ích kiểm tra tối đa {INITIAL_SCAN_LIMIT} tin gần nhất. Bạn có thể tắt gửi ảnh trong Cài đặt. Máy chủ không lưu nội dung khi phân tích.
                  </p>
                )}
                {consentWarning && !s.consentGiven && (
                  <p role="alert" className="mb-1.5 text-center text-[12px] font-semibold text-amber-800">
                    Vui lòng tick đồng ý điều khoản bên dưới để sử dụng
                  </p>
                )}
                <div
                  key={nudgeKey}
                  className={`flex items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 shadow-soft transition-colors ${
                    s.consentGiven
                      ? 'border-forest-leaf/30 bg-forest-mint/70'
                      : consentWarning
                        ? 'animate-consent-nudge border-amber-500 bg-amber-100 ring-2 ring-amber-300'
                        : 'border-amber-300 bg-amber-50'
                  }`}
                >
                  <input
                    id="consent-checkbox"
                    type="checkbox"
                    aria-label="Đồng ý điều khoản bảo mật và quyền riêng tư"
                    className="h-4 w-4 shrink-0 cursor-pointer rounded accent-forest-leaf"
                    checked={s.consentGiven}
                    onChange={(e) => handleConsentChange(e.target.checked)}
                  />
                  <div className="flex-1 text-[12.5px] font-medium leading-snug text-forest-ink">
                    <label htmlFor="consent-checkbox" className="cursor-pointer">
                      {s.consentGiven ? 'Đã đồng ý ' : 'Đồng ý '}
                    </label>
                    <a
                      href={`${browser.runtime.getURL('/privacy.html')}#bao-mat`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-forest-deep underline decoration-forest-deep/70 underline-offset-2 transition-colors hover:text-forest-leaf"
                    >
                      điều khoản bảo mật
                    </a>
                    <label htmlFor="consent-checkbox" className="cursor-pointer">
                      {' & '}
                    </label>
                    <a
                      href={`${browser.runtime.getURL('/privacy.html')}#quyen-rieng-tu`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-forest-deep underline decoration-forest-deep/70 underline-offset-2 transition-colors hover:text-forest-leaf"
                    >
                      quyền riêng tư
                    </a>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
