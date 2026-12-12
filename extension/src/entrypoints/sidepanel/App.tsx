import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRightIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CloseIcon,
  RefreshIcon,
  SearchChatIcon,
  SettingsIcon,
  ShieldIcon,
  WifiOffIcon,
} from '@/components/Icons';
import { MessageCheckPage } from '@/components/MessageCheckPage';
import { PangolinMascot } from '@/components/PangolinMascot';
import { PangolinShieldButton } from '@/components/PangolinShieldButton';
import { PLATFORM_LIST, PlatformIcon } from '@/components/PlatformIcons';
import { INITIAL_SCAN_LIMIT } from '@/lib/constants';
import type { HealthReply } from '@/lib/messages';
import { getSettings, onSettingsChanged, saveSettings, type Settings } from '@/lib/settings';
import { getStats, onStatsChanged, type Stats } from '@/lib/stats';

type PanelPage = 'shield' | 'check';

export default function App() {
  const [s, setS] = useState<Settings | null>(null);
  const [stats, setStats] = useState<Stats>({ checked: 0, warned: 0 });
  const [online, setOnline] = useState<boolean | null>(null);
  const [retryingHealth, setRetryingHealth] = useState(false);
  const [page, setPage] = useState<PanelPage>('shield');
  const [appsOpen, setAppsOpen] = useState(false);
  const [consentWarning, setConsentWarning] = useState(false);
  const [nudgeKey, setNudgeKey] = useState(0);

  const refreshStats = () => void getStats().then(setStats);
  // Switching to another chat platform's tab: back to "Bảo vệ" instead of loading its messages straight away.
  const goToShield = useCallback(() => setPage('shield'), []);

  const checkHealth = useCallback(async () => {
    setRetryingHealth(true);
    try {
      const r = (await browser.runtime.sendMessage({ type: 'HEALTH' })) as HealthReply;
      setOnline(r.ok && r.health.status === 'ok');
    } catch {
      setOnline(false);
    } finally {
      setRetryingHealth(false);
    }
  }, []);

  useEffect(() => {
    void getSettings().then(setS);
    refreshStats();
    const unsubSettings = onSettingsChanged(setS);
    const unsubStats = onStatsChanged(setStats);
    void checkHealth();
    return () => {
      unsubSettings();
      unsubStats();
    };
  }, [checkHealth]);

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

  const handleQuickEnableFromCheck = async () => {
    if (!s.consentGiven) {
      promptConsent();
      return;
    }
    if (!activePlatforms.length) {
      await update({
        enabled: true,
        platforms: { zalo: true, messenger: true, instagram: true, discord: true },
      });
      return;
    }
    await update({ enabled: true });
  };

  const fixedCheckLayout = page === 'check' && isProtecting && activePlatforms.length > 0;

  return (
    <main
      className={`flex w-full flex-col bg-forest-paper px-4 pb-4 pt-3.5 text-[14px] text-forest-ink ${
        fixedCheckLayout ? 'h-screen overflow-hidden' : 'min-h-screen'
      }`}
    >
      <div className={`mx-auto flex w-full max-w-[420px] flex-1 flex-col ${fixedCheckLayout ? 'min-h-0' : ''}`}>
        {/* Thanh trên: tên ứng dụng bên trái · Cài đặt & Đóng bên phải */}
        <header className="flex shrink-0 items-center justify-between gap-2">
          <div
            title={online === false ? 'Tạm chưa kết nối được hệ thống kiểm tra' : 'ScamShield sẵn sàng bảo vệ'}
            className="inline-flex items-center gap-2 rounded-full border border-forest-line bg-white px-3.5 py-1.5 text-[13.5px] font-bold tracking-tight text-forest-ink shadow-soft"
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
            <button
              type="button"
              aria-label="Mở cài đặt"
              title="Cài đặt"
              onClick={() => void browser.runtime.openOptionsPage()}
              className="ui-pill-btn h-9 w-9 p-0 text-forest-muted hover:text-forest-deep"
            >
              <SettingsIcon size={18} />
            </button>

            <button
              type="button"
              aria-label="Đóng bảng bên"
              title="Đóng"
              onClick={() => window.close()}
              className="ui-pill-btn h-9 w-9 p-0 text-forest-muted hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
            >
              <CloseIcon size={16} strokeWidth={2.2} />
            </button>
          </div>
        </header>

        {/* Thông báo rõ ràng khi tạm mất kết nối thay vì chỉ để chấm đỏ khó hiểu */}
        {online === false && (
          <div
            role="status"
            className="mt-2.5 flex items-center justify-between gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2 text-[12.5px] text-rose-900"
          >
            <div className="flex min-w-0 items-center gap-2">
              <WifiOffIcon size={15} className="text-rose-600" />
              <span className="leading-snug">Tạm mất kết nối hệ thống kiểm tra.</span>
            </div>
            <button
              type="button"
              disabled={retryingHealth}
              onClick={() => void checkHealth()}
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11.5px] font-semibold text-rose-700 ring-1 ring-rose-200 transition-colors hover:bg-rose-100/60 disabled:opacity-60"
            >
              <RefreshIcon size={12} className={retryingHealth ? 'animate-spin' : ''} />
              Thử lại
            </button>
          </div>
        )}

        {/* Bộ chuyển 2 trang: Bảo vệ · Kiểm tra tin */}
        <nav
          aria-label="Chọn trang"
          className="mt-3 grid shrink-0 grid-cols-2 gap-1 rounded-2xl border border-forest-line bg-white p-1 shadow-soft"
        >
          <button
            type="button"
            aria-current={page === 'shield' ? 'page' : undefined}
            onClick={() => setPage('shield')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-[13.5px] font-semibold transition-colors ${
              page === 'shield'
                ? 'bg-forest-leaf text-white shadow-sm'
                : 'text-forest-muted hover:bg-forest-paper hover:text-forest-ink'
            }`}
          >
            <ShieldIcon size={15} />
            <span>Bảo vệ</span>
          </button>
          <button
            type="button"
            aria-current={page === 'check' ? 'page' : undefined}
            onClick={() => (s.consentGiven ? setPage('check') : promptConsent())}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-[13.5px] font-semibold transition-colors ${
              page === 'check'
                ? 'bg-forest-leaf text-white shadow-sm'
                : 'text-forest-muted hover:bg-forest-paper hover:text-forest-ink'
            }`}
          >
            <SearchChatIcon size={15} />
            <span>Kiểm tra tin</span>
          </button>
        </nav>

        {page === 'check' && (!isProtecting || !activePlatforms.length) ? (
          <div className="ui-card mt-4 flex flex-col items-center p-5 text-center">
            <PangolinMascot mood="sleep" size={72} />
            <h2 className="mt-3 text-[16px] font-bold text-forest-ink">Chưa bật bảo vệ</h2>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-forest-muted">
              {!activePlatforms.length
                ? 'Hãy chọn ít nhất một ứng dụng trò chuyện và bật bảo vệ để kiểm tra tin nhắn.'
                : 'Bật bảo vệ để chú tê tê giúp bạn đọc và kiểm tra tin nhắn ngay trong cuộc trò chuyện.'}
            </p>
            <button
              type="button"
              className="ui-btn-primary mt-4 w-full"
              onClick={() => void handleQuickEnableFromCheck()}
            >
              <ShieldIcon size={17} />
              <span>{!activePlatforms.length ? 'Bật bảo vệ tất cả ứng dụng' : 'Bật bảo vệ ngay'}</span>
            </button>
            <button
              type="button"
              className="mt-2.5 text-[13px] font-semibold text-forest-deep hover:underline"
              onClick={() => setPage('shield')}
            >
              Quay lại trang Bảo vệ
            </button>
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
              {/* Trạng thái đang bật / tắt + linh vật tê tê chính giữa */}
              <div className="flex flex-col items-center">
                <span
                  className={`inline-flex items-center gap-2 rounded-full px-4 py-1 text-[13.5px] font-semibold transition-colors ${
                    !s.consentGiven
                      ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-300'
                      : isProtecting
                        ? 'bg-forest-mint text-forest-deep ring-1 ring-forest-leaf/30'
                        : 'bg-slate-200/80 text-slate-700 ring-1 ring-slate-300/80'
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

                <div className="mt-4">
                  <PangolinShieldButton
                    active={isProtecting}
                    locked={!s.consentGiven}
                    onToggle={handleToggleProtection}
                  />
                </div>

                <p className="mt-3 text-center text-[13px] leading-snug text-forest-muted">
                  {!s.consentGiven
                    ? 'Tick đồng ý ở bên dưới để mở khóa chú tê tê bảo vệ.'
                    : isProtecting
                      ? 'Chú tê tê đang canh gác. Nhấn lại vào hình nếu muốn tạm tắt.'
                      : 'Nhấn vào chú tê tê để bắt đầu bảo vệ tin nhắn của bạn.'}
                </p>

                {isProtecting && activePlatforms.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPage('check')}
                    className="mt-3.5 inline-flex items-center gap-1.5 rounded-full bg-forest-leaf px-4 py-2 text-[13.5px] font-semibold text-white shadow-soft-green transition-all hover:bg-forest-deep active:scale-[0.98]"
                  >
                    <span>Kiểm tra tin nhắn đang mở</span>
                    <ArrowRightIcon size={15} />
                  </button>
                )}
              </div>

              {/* Khu vực chọn ứng dụng được bảo vệ */}
              <div className="mt-5">
                {appsOpen && s.consentGiven ? (
                  <section className="ui-card animate-drawer-open overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setAppsOpen(false)}
                      className="flex w-full items-center justify-between border-b border-forest-line bg-forest-mint/60 px-4 py-2.5 text-left transition-colors hover:bg-forest-mint"
                    >
                      <span className="text-[13.5px] font-semibold text-forest-ink">
                        Ứng dụng đang bảo vệ ({activePlatforms.length}/{PLATFORM_LIST.length})
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[12px] font-semibold text-forest-deep shadow-sm ring-1 ring-forest-line">
                        Thu gọn
                        <ChevronUpIcon size={13} strokeWidth={2.3} />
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
                    <div className="flex justify-center">
                      <button
                        type="button"
                        aria-expanded={appsOpen}
                        aria-disabled={!s.consentGiven}
                        aria-label="Chọn ứng dụng được bảo vệ"
                        onClick={handleOpenApps}
                        className={`ui-pill-btn min-w-[208px] px-4 py-2 ${
                          !s.consentGiven
                            ? 'cursor-not-allowed opacity-55 hover:border-forest-line hover:bg-white'
                            : ''
                        }`}
                      >
                        {activePlatforms.length > 0 ? (
                          <span className="flex items-center gap-2">
                            {activePlatforms.map((p) => (
                              <PlatformIcon key={p.key} platform={p.key} size={23} />
                            ))}
                          </span>
                        ) : (
                          <span className="text-[13px] font-medium text-forest-muted">Chọn ứng dụng bảo vệ</span>
                        )}
                        <ChevronDownIcon size={15} strokeWidth={2.2} className="ml-0.5 text-forest-muted" />
                      </button>
                    </div>

                    {/* Thống kê phiên rõ ràng, dễ đọc */}
                    <section
                      aria-label="Thống kê phiên"
                      className={`mt-5 grid grid-cols-[1fr_auto_1fr] items-center rounded-2xl border border-forest-line bg-white/85 py-3.5 text-center shadow-soft transition-opacity ${
                        !s.consentGiven ? 'opacity-55' : ''
                      }`}
                    >
                      <div className="px-2">
                        <div className="tabular-nums text-[28px] font-bold leading-none tracking-tight text-forest-deep">
                          {stats.checked}
                        </div>
                        <div className="mt-1.5 text-[12.5px] font-medium text-forest-muted">Đã kiểm tra</div>
                      </div>

                      <div aria-hidden="true" className="h-10 w-px bg-forest-line" />

                      <div className="px-2">
                        <div className="tabular-nums text-[28px] font-bold leading-none tracking-tight text-rose-600">
                          {stats.warned}
                        </div>
                        <div className="mt-1.5 text-[12.5px] font-medium text-forest-muted">Đã cảnh báo</div>
                      </div>
                    </section>
                  </>
                )}
              </div>
            </div>

            {/* Khu vực đồng ý điều khoản bảo mật & quyền riêng tư */}
            {!(appsOpen && s.consentGiven) && (
              <div className="mt-5">
                {!s.consentGiven && (
                  <p className="mb-2.5 rounded-xl bg-forest-surface px-3 py-2.5 text-[12.5px] leading-relaxed text-forest-ink">
                    Khi bật bảo vệ, tin nhắn người khác gửi trên trang bạn chọn (tối đa {INITIAL_SCAN_LIMIT} tin gần nhất) sẽ được gửi lên ScamShield để phát hiện lừa đảo. Hệ thống <strong>không lưu</strong> nội dung tin nhắn và không lấy tên hay ảnh đại diện của bạn.
                  </p>
                )}
                {consentWarning && !s.consentGiven && (
                  <p role="alert" className="mb-1.5 text-center text-[12.5px] font-semibold text-amber-800">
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
                      {s.consentGiven ? 'Đã đồng ý ' : 'Tôi đồng ý '}
                    </label>
                    <a
                      href={`${browser.runtime.getURL('/privacy.html')}#bao-mat`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-forest-deep underline decoration-forest-deep/70 transition-colors hover:text-forest-leaf"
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
                      className="font-semibold text-forest-deep underline decoration-forest-deep/70 transition-colors hover:text-forest-leaf"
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
