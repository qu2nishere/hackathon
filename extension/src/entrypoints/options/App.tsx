import { useEffect, useState } from 'react';
import { getSettings, saveSettings, type Settings } from '@/lib/settings';

export default function App() {
  const [s, setS] = useState<Settings | null>(null);
  useEffect(() => {
    void getSettings().then(setS);
  }, []);
  if (!s) return null;
  const update = async (patch: Partial<Settings>) => setS(await saveSettings(patch));

  return (
    <main className="mx-auto max-w-2xl p-8 font-sans text-gray-900">
      <h1 className="text-2xl font-semibold">ScamShield — Cài đặt</h1>

      <section className="mt-6 rounded-xl border p-5">
        <h2 className="text-lg font-semibold">Quyền riêng tư</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          <li>ScamShield đọc tin nhắn <b>người khác gửi cho bạn</b> trên các trang chat đã bật.</li>
          <li>Mặc định chỉ tin có dấu hiệu đáng ngờ, có link hoặc có ảnh mới được gửi lên máy chủ để phân tích.</li>
          <li>Không gửi tên, ảnh đại diện hay mã cuộc trò chuyện. Máy chủ <b>không lưu</b> nội dung tin nhắn.</li>
          <li>Bạn có thể tắt bất kỳ lúc nào.</li>
        </ul>
        <label className="mt-4 flex items-center gap-2">
          <input type="checkbox" checked={s.consentGiven} onChange={(e) => update({ consentGiven: e.target.checked })} />
          <span>Tôi đã đọc và đồng ý</span>
        </label>
      </section>

      <section className="mt-6 space-y-3 rounded-xl border p-5 text-sm">
        <h2 className="text-lg font-semibold">Phân tích</h2>
        <label className="flex items-center justify-between">
          <span>Chế độ</span>
          <select value={s.mode} onChange={(e) => update({ mode: e.target.value as Settings['mode'] })}>
            <option value="prefilter">Chỉ gửi tin đáng ngờ (khuyên dùng)</option>
            <option value="all">Kiểm tra mọi tin</option>
          </select>
        </label>
        <Toggle label="Phân tích hình ảnh" checked={s.analyzeImages} onChange={(v) => update({ analyzeImages: v })} />
        <Toggle label="Hiện nhãn xanh cho tin an toàn" checked={s.showSafeBadge} onChange={(v) => update({ showSafeBadge: v })} />
        <Toggle label="Quét cả tin nhắn của tôi" checked={s.scanOwnMessages} onChange={(v) => update({ scanOwnMessages: v })} />
        <Toggle label="Khi báo sai, gửi kèm nội dung tin để cải thiện model" checked={s.feedbackIncludeText} onChange={(v) => update({ feedbackIncludeText: v })} />
        <label className="block">
          <span>Địa chỉ máy chủ</span>
          <input className="mt-1 w-full rounded border p-2" value={s.serverUrl} onChange={(e) => update({ serverUrl: e.target.value.trim() })} />
        </label>
      </section>
    </main>
  );
}

function Toggle(p: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between">
      <span>{p.label}</span>
      <input type="checkbox" checked={p.checked} onChange={(e) => p.onChange(e.target.checked)} />
    </label>
  );
}
