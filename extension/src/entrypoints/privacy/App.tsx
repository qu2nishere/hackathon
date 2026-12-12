import { useEffect, useState } from 'react';
import { CheckIcon, LockIcon, ShieldCheckIcon } from '@/components/Icons';
import { PangolinMascot } from '@/components/PangolinMascot';
import { INITIAL_SCAN_LIMIT } from '@/lib/constants';
import { getSettings, saveSettings, type Settings } from '@/lib/settings';

export default function App() {
  const [s, setS] = useState<Settings | null>(null);

  useEffect(() => {
    void getSettings().then(setS);
  }, []);

  const handleConsent = async (consentGiven: boolean) => {
    const next = await saveSettings(
      consentGiven ? { consentGiven: true } : { consentGiven: false, enabled: false },
    );
    setS(next);
  };

  return (
    <main className="mx-auto max-w-2xl px-5 py-8 text-[15px] text-forest-ink">
      <header className="flex flex-col items-start gap-4 rounded-3xl bg-gradient-to-br from-forest-leaf to-forest-deep p-6 text-white shadow-soft-green sm:flex-row sm:items-center">
        <div className="shrink-0">
          <PangolinMascot mood={s?.consentGiven ? 'happy' : 'alert'} size={84} />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Điều khoản bảo mật &amp; Quyền riêng tư</h1>
          <p className="mt-1 max-w-[58ch] text-[14.5px] leading-relaxed text-emerald-50">
            Giải thích rõ ràng, dễ hiểu về cách ScamShield bảo vệ bạn và tôn trọng quyền riêng tư của bạn.
          </p>
        </div>
      </header>

      <section id="bao-mat" className="ui-card mt-6 overflow-hidden scroll-mt-6">
        <div className="flex items-center gap-2 border-b border-forest-line bg-forest-surface/80 px-6 py-4">
          <ShieldCheckIcon size={18} className="text-forest-deep" />
          <h2 className="text-[16.5px] font-bold text-forest-ink">Cách ScamShield hoạt động</h2>
        </div>
        <div className="max-w-[65ch] space-y-3.5 p-6 text-[14.5px] leading-relaxed text-forest-ink">
          <p>
            Khi bạn bật bảo vệ, <strong>tin nhắn người khác gửi đến trên các trang bạn đã chọn</strong> (tối đa{' '}
            {INITIAL_SCAN_LIMIT} tin gần nhất khi mở cuộc trò chuyện) sẽ được gửi lên hệ thống ScamShield để kiểm tra dấu hiệu lừa đảo. Bạn có thể tắt kiểm tra hình ảnh bất kỳ lúc nào trong phần Cài đặt.
          </p>
          <p>
            <strong>Không lưu nội dung tin nhắn:</strong> Hệ thống chỉ xử lý tức thời để trả về kết quả cảnh báo và lời khuyên, hoàn toàn không lưu lại tin nhắn, chữ trong ảnh, hình ảnh gốc hay đường link của bạn.
          </p>
          <p>
            <strong>Lưu ý khi sử dụng:</strong> Cảnh báo giúp bạn phát hiện sớm nguy cơ lừa đảo. Trước khi chuyển tiền hoặc cung cấp thông tin quan trọng, bạn vẫn nên gọi điện hoặc gọi video trực tiếp để xác minh người quen.
          </p>
        </div>
      </section>

      <section id="quyen-rieng-tu" className="ui-card mt-6 overflow-hidden scroll-mt-6">
        <div className="flex items-center gap-2 border-b border-forest-line bg-forest-surface/80 px-6 py-4">
          <LockIcon size={18} className="text-forest-deep" />
          <h2 className="text-[16.5px] font-bold text-forest-ink">Cam kết quyền riêng tư của bạn</h2>
        </div>
        <div className="p-6">
          <ul className="max-w-[65ch] space-y-3 text-[14.5px] leading-relaxed">
            <PrivacyRow>
              Chỉ hoạt động trên các ứng dụng bạn bật (Zalo, Messenger, Instagram, Discord) và chỉ đọc{' '}
              <strong>tin nhắn người khác gửi tới</strong>.
            </PrivacyRow>
            <PrivacyRow>
              Không thu thập họ tên, ảnh đại diện, danh bạ hay mã cuộc trò chuyện của bạn.
            </PrivacyRow>
            <PrivacyRow>
              Kết quả kiểm tra tạm lưu trên trình duyệt để tránh kiểm tra lặp lại và sẽ tự động xóa khi bạn đóng trình duyệt.
            </PrivacyRow>
            <PrivacyRow>
              Khi bạn chủ động góp ý kết quả chưa đúng, nội dung tin nhắn chỉ được gửi kèm nếu bạn bật tùy chọn đó trong Cài đặt.
            </PrivacyRow>
            <PrivacyRow>
              Bạn luôn có toàn quyền tắt bảo vệ hoặc hủy đồng ý bất kỳ lúc nào.
            </PrivacyRow>
          </ul>
        </div>
      </section>

      {s && (
        <section className="ui-card mt-6 flex flex-col gap-3.5 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-[14.5px] font-medium leading-snug text-forest-ink">
            {s.consentGiven
              ? 'Bạn đã đồng ý với điều khoản bảo mật & quyền riêng tư của ScamShield.'
              : 'Đồng ý điều khoản để bắt đầu sử dụng chú tê tê bảo vệ.'}
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            {s.consentGiven ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleConsent(false)}
                  className="ui-btn-secondary text-forest-muted hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                >
                  Hủy đồng ý
                </button>
                <button
                  type="button"
                  onClick={() => void browser.runtime.openOptionsPage()}
                  className="rounded-xl bg-forest-leaf px-4 py-2 text-[13.5px] font-semibold text-white shadow-sm transition-colors hover:bg-forest-deep"
                >
                  Mở cài đặt
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void handleConsent(true)}
                className="rounded-xl bg-forest-leaf px-5 py-2.5 text-[14px] font-semibold text-white shadow-soft-green transition-colors hover:bg-forest-deep"
              >
                Tôi đã đọc và đồng ý
              </button>
            )}
          </div>
        </section>
      )}
    </main>
  );
}

function PrivacyRow({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-forest-mint text-forest-deep">
        <CheckIcon size={13} strokeWidth={2.5} />
      </span>
      <span>{children}</span>
    </li>
  );
}
