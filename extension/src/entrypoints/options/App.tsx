import { useEffect, useState } from 'react';
import { PangolinMascot } from '@/components/PangolinMascot';
import { getSettings, saveSettings, type Settings } from '@/lib/settings';

export default function App() {
  const [s, setS] = useState<Settings | null>(null);
  useEffect(() => {
    void getSettings().then(setS);
  }, []);
  if (!s) return null;
  const update = async (patch: Partial<Settings>) => setS(await saveSettings(patch));

  return (
    <main className="mx-auto max-w-2xl px-5 py-8 text-[15px] text-forest-ink">
      {/* Header thân thiện, dễ đọc cho mọi lứa tuổi */}
      <header className="flex flex-col items-start gap-4 rounded-3xl bg-gradient-to-br from-forest-leaf to-forest-deep p-6 text-white shadow-soft-green sm:flex-row sm:items-center">
        <div className="shrink-0">
          <PangolinMascot mood={s.consentGiven ? (s.enabled ? 'happy' : 'sleep') : 'alert'} size={88} />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">ScamShield</h1>
          <p className="mt-1 max-w-prose text-[15px] leading-relaxed text-emerald-50">
            Trợ lý phát hiện sớm tin nhắn, đường link và hình ảnh có dấu hiệu lừa đảo ngay trong khung trò chuyện
            của bạn.
          </p>
        </div>
      </header>

      {/* Quyền riêng tư đặt trên cùng */}
      <section className="ui-card mt-6 overflow-hidden">
        <div className="border-b border-forest-line bg-forest-mint/50 px-6 py-4">
          <h2 className="text-[17px] font-bold text-forest-ink">Quyền riêng tư và cách hoạt động</h2>
        </div>
        <div className="p-6">
          <ul className="space-y-3 text-[15px] leading-relaxed text-forest-ink">
            <li className="flex items-start gap-3">
              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-forest-mint text-[12px] font-bold text-forest-deep">
                ✓
              </span>
              <span>
                Chỉ đọc tin nhắn <strong>người khác gửi cho bạn</strong> trên các trang trò chuyện đã bật.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-forest-mint text-[12px] font-bold text-forest-deep">
                ✓
              </span>
              <span>
                Mặc định chỉ tin có dấu hiệu đáng ngờ, có đường link hoặc có ảnh mới gửi lên máy chủ để phân tích.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-forest-mint text-[12px] font-bold text-forest-deep">
                ✓
              </span>
              <span>
                Không gửi tên, ảnh đại diện hay mã cuộc trò chuyện. Máy chủ <strong>không lưu</strong> nội dung
                tin nhắn.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-forest-mint text-[12px] font-bold text-forest-deep">
                ✓
              </span>
              <span>Bạn có thể tạm dừng hoặc tắt từng nền tảng bất kỳ lúc nào.</span>
            </li>
          </ul>

          <label
            className={`mt-5 flex cursor-pointer items-center gap-3 rounded-xl border p-4 font-semibold transition-colors ${
              s.consentGiven
                ? 'border-forest-leaf/35 bg-forest-mint/70 text-forest-deep'
                : 'border-amber-300 bg-amber-50 text-forest-ink hover:bg-amber-100/70'
            }`}
          >
            <input
              type="checkbox"
              className="h-5 w-5 shrink-0 rounded accent-forest-leaf"
              checked={s.consentGiven}
              onChange={(e) =>
                void update(
                  e.target.checked ? { consentGiven: true } : { consentGiven: false, enabled: false },
                )
              }
            />
            <span>
              {s.consentGiven
                ? 'Bạn đã đồng ý chính sách quyền riêng tư và bật bảo vệ'
                : 'Tôi đã đọc và đồng ý bật bảo vệ ScamShield'}
            </span>
          </label>
        </div>
      </section>

      {/* Cài đặt phân tích — chỉ mở khóa sau khi đồng ý quyền riêng tư */}
      <section className={`ui-card mt-6 overflow-hidden ${!s.consentGiven ? 'opacity-65' : ''}`}>
        <div className="flex items-center justify-between border-b border-forest-line bg-forest-mint/50 px-6 py-4">
          <h2 className="text-[17px] font-bold text-forest-ink">Tùy chọn phân tích</h2>
          {!s.consentGiven && (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[12px] font-semibold text-amber-900">
              Cần đồng ý ở trên
            </span>
          )}
        </div>
        <fieldset disabled={!s.consentGiven} className="space-y-5 p-6 disabled:cursor-not-allowed">
          <div>
            <span className="block text-[14px] font-semibold text-forest-muted">Chế độ gửi kiểm tra</span>
            <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
              <ModeButton
                active={s.mode === 'prefilter'}
                title="Chỉ gửi tin đáng ngờ"
                desc="Riêng tư hơn, khuyên dùng hằng ngày."
                onClick={() => void update({ mode: 'prefilter' })}
              />
              <ModeButton
                active={s.mode === 'all'}
                title="Kiểm tra mọi tin"
                desc="Quét toàn bộ tin đến dài từ 10 ký tự."
                onClick={() => void update({ mode: 'all' })}
              />
            </div>
          </div>

          <div className="divide-y divide-forest-line/80 rounded-xl border border-forest-line bg-forest-paper/60 px-4">
            <Toggle
              label="Phân tích hình ảnh và mã QR"
              hint="Đọc chữ và kiểm tra link ẩn trong ảnh gửi đến."
              checked={s.analyzeImages}
              onChange={(v) => void update({ analyzeImages: v })}
            />
            <Toggle
              label="Hiện nhãn xanh cho tin an toàn"
              hint="Mặc định ẩn để khung trò chuyện gọn gàng."
              checked={s.showSafeBadge}
              onChange={(v) => void update({ showSafeBadge: v })}
            />
            <Toggle
              label="Quét cả tin nhắn của tôi"
              hint="Hữu ích khi tự kiểm thử cảnh báo."
              checked={s.scanOwnMessages}
              onChange={(v) => void update({ scanOwnMessages: v })}
            />
            <Toggle
              label="Gửi kèm nội dung khi bấm Báo sai"
              hint="Giúp đội ngũ cải thiện độ chính xác mô hình."
              checked={s.feedbackIncludeText}
              onChange={(v) => void update({ feedbackIncludeText: v })}
            />
          </div>

          <label className="block">
            <span className="text-[14px] font-semibold text-forest-muted">Địa chỉ máy chủ phân tích</span>
            <input
              className="mt-1.5 w-full rounded-xl border border-forest-line bg-white px-3.5 py-2.5 text-[14.5px] text-forest-ink shadow-sm transition-colors focus:border-forest-leaf disabled:bg-slate-50"
              value={s.serverUrl}
              onChange={(e) => void update({ serverUrl: e.target.value.trim() })}
            />
          </label>
        </fieldset>
      </section>

      {/* Xem trước các mức nhãn cảnh báo */}
      <section className="ui-card mt-6 p-6">
        <h2 className="text-[15.5px] font-bold text-forest-ink">Mẫu nhãn hiển thị cạnh tin nhắn</h2>
        <p className="mt-1 text-[13.5px] text-forest-muted">
          Bấm vào nhãn trong khung trò chuyện để xem lý do chi tiết và lời khuyên phòng tránh.
        </p>
        <div className="mt-3.5 flex flex-wrap gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#15803D] px-3 py-1 text-[13px] font-semibold text-white shadow-sm">
            ✓ An toàn
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF08A] px-3 py-1 text-[13px] font-semibold text-[#713F12] ring-1 ring-amber-400">
            ⚠ Đáng ngờ
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DC2626] px-3 py-1 text-[13px] font-semibold text-white shadow-sm">
            ⛔ Nguy hiểm — có thể là lừa đảo
          </span>
        </div>
      </section>
    </main>
  );
}

function ModeButton(p: { active: boolean; title: string; desc: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={p.active}
      onClick={p.onClick}
      className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-all ${
        p.active
          ? 'border-forest-leaf bg-forest-mint/70 text-forest-ink shadow-sm ring-1 ring-forest-leaf/30'
          : 'border-forest-line bg-white text-forest-ink hover:border-forest-leaf/40 hover:bg-forest-paper'
      }`}
    >
      <span className="flex w-full items-center justify-between text-[14.5px] font-semibold">
        <span>{p.title}</span>
        <span
          aria-hidden="true"
          className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
            p.active ? 'bg-forest-leaf text-white' : 'border border-forest-line bg-white'
          }`}
        >
          {p.active ? '✓' : ''}
        </span>
      </span>
      <span className="mt-1 text-[13px] text-forest-muted">{p.desc}</span>
    </button>
  );
}

function Toggle(p: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5">
      <div>
        <div className="text-[14.5px] font-semibold text-forest-ink">{p.label}</div>
        <div className="text-[13px] text-forest-muted">{p.hint}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={p.checked}
        aria-label={p.label}
        onClick={() => p.onChange(!p.checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
          p.checked ? 'bg-forest-leaf' : 'bg-slate-200'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
            p.checked ? 'translate-x-[22px]' : 'translate-x-0.5'
          }`}
        />
      </button>
    </div>
  );
}
