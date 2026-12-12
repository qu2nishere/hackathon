import { INITIAL_SCAN_LIMIT } from '@/lib/constants';
import { useEffect, useState } from 'react';
import { PangolinMascot } from '@/components/PangolinMascot';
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
          <p className="mt-1 text-[14.5px] leading-relaxed text-emerald-50">
            Minh bạch cách ScamShield xử lý tin nhắn, đường link và hình ảnh để bảo vệ bạn an toàn.
          </p>
        </div>
      </header>

      <section id="bao-mat" className="ui-card mt-6 overflow-hidden scroll-mt-6">
        <div className="border-b border-forest-line bg-forest-mint/50 px-6 py-4">
          <h2 className="text-[17px] font-bold text-forest-ink">1. Điều khoản bảo mật</h2>
        </div>
        <div className="space-y-3 p-6 leading-relaxed text-forest-ink">
          <p>
            Khi bật bảo vệ, <strong>mọi tin nhắn người khác gửi cho bạn trên các trang đã bật</strong> sẽ được
            gửi lên máy chủ ScamShield để phân tích. Khi mở cuộc trò chuyện, tiện ích chỉ kiểm tra tối đa {INITIAL_SCAN_LIMIT} tin
            gần nhất. Bạn có thể tắt gửi ảnh trong Cài đặt.
          </p>
          <p>
            <strong>Không lưu trữ nội dung tin nhắn:</strong> Máy chủ chỉ xử lý trong bộ nhớ tạm để trả về mức độ
            rủi ro và lý do cảnh báo; không lưu nội dung tin nhắn, văn bản đọc từ ảnh (OCR), ảnh gốc hay đường
            link đầy đủ vào nhật ký hệ thống.
          </p>
          <p>
            <strong>Phạm vi cảnh báo:</strong> Kết quả phân tích mang tính hỗ trợ nhận diện sớm rủi ro lừa đảo.
            Bạn vẫn nên xác minh trực tiếp (ví dụ gọi điện/video) trước khi chuyển tiền hoặc cung cấp thông tin cá
            nhân.
          </p>
        </div>
      </section>

      <section id="quyen-rieng-tu" className="ui-card mt-6 overflow-hidden scroll-mt-6">
        <div className="border-b border-forest-line bg-forest-mint/50 px-6 py-4">
          <h2 className="text-[17px] font-bold text-forest-ink">2. Quyền riêng tư của bạn</h2>
        </div>
        <div className="p-6">
          <ul className="space-y-3 leading-relaxed">
            <li className="flex items-start gap-3">
              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-forest-mint text-[12px] font-bold text-forest-deep">
                ✓
              </span>
              <span>
                Chỉ hoạt động trên các nền tảng trò chuyện bạn cho phép (Zalo, Messenger, Instagram, Discord) và mặc
                định chỉ đọc <strong>tin nhắn người khác gửi đến</strong>.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-forest-mint text-[12px] font-bold text-forest-deep">
                ✓
              </span>
              <span>
                Không thu thập họ tên, ảnh đại diện, danh bạ hay mã cuộc trò chuyện của bạn.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-forest-mint text-[12px] font-bold text-forest-deep">
                ✓
              </span>
              <span>
                Bộ nhớ đệm trên trình duyệt lưu mã băm và kết quả cảnh báo rút gọn trong phiên và tự xóa khi đóng trình duyệt.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-forest-mint text-[12px] font-bold text-forest-deep">
                ✓
              </span>
              <span>
                Khi bạn bấm <em>Báo sai</em>, nội dung tin nhắn chỉ được gửi kèm nếu bạn chủ động bật tùy chọn đó
                trong phần Cài đặt. Khi đó, máy chủ lưu nội dung cùng phản hồi để cải thiện mô hình.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-forest-mint text-[12px] font-bold text-forest-deep">
                ✓
              </span>
              <span>Bạn có toàn quyền tắt bảo vệ hoặc hủy đồng ý bất kỳ lúc nào.</span>
            </li>
          </ul>
        </div>
      </section>

      {s && (
        <section className="ui-card mt-6 flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-[14.5px] font-medium text-forest-ink">
            {s.consentGiven
              ? 'Bạn đã đồng ý với điều khoản bảo mật & quyền riêng tư của ScamShield.'
              : 'Đồng ý điều khoản để mở khóa tính năng bảo vệ trong tiện ích.'}
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            {s.consentGiven ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleConsent(false)}
                  className="rounded-xl border border-forest-line bg-white px-4 py-2 text-[13.5px] font-semibold text-forest-muted hover:bg-rose-50 hover:text-rose-700"
                >
                  Hủy đồng ý
                </button>
                <button
                  type="button"
                  onClick={() => void browser.runtime.openOptionsPage()}
                  className="rounded-xl bg-forest-leaf px-4 py-2 text-[13.5px] font-semibold text-white shadow-sm hover:bg-forest-deep"
                >
                  Mở cài đặt
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void handleConsent(true)}
                className="rounded-xl bg-forest-leaf px-5 py-2.5 text-[14px] font-semibold text-white shadow-sm hover:bg-forest-deep"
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
