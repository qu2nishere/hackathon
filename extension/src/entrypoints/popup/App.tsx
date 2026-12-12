import { useEffect, useState } from 'react';
import type { HealthReply } from '@/lib/messages';
import { getSettings, saveSettings, type Settings } from '@/lib/settings';
import { getStats, type Stats } from '@/lib/stats';
import type { Platform } from '@/lib/types';

const PLATFORMS: { key: Platform; label: string }[] = [
  { key: 'zalo', label: 'Zalo' },
  { key: 'messenger', label: 'Messenger' },
  { key: 'telegram', label: 'Telegram' },
  { key: 'discord', label: 'Discord' },
];

export default function App() {
  const [s, setS] = useState<Settings | null>(null);
  const [stats, setStats] = useState<Stats>({ checked: 0, warned: 0 });
  const [online, setOnline] = useState<boolean | null>(null);

  useEffect(() => {
    void getSettings().then(setS);
    void getStats().then(setStats);
    void browser.runtime.sendMessage({ type: 'HEALTH' }).then((r: HealthReply) => setOnline(r.ok && r.health.model_loaded));
  }, []);

  if (!s) return null;
  const update = async (patch: Partial<Settings>) => setS(await saveSettings(patch));

  return (
    <main className="w-72 p-4 font-sans text-sm text-gray-900">
      <h1 className="text-base font-semibold">ScamShield</h1>
      {!s.consentGiven && (
        <button className="mt-3 w-full rounded-lg bg-amber-100 p-2 text-left" onClick={() => browser.runtime.openOptionsPage()}>
          Bạn cần đồng ý chính sách quyền riêng tư để bật bảo vệ →
        </button>
      )}
      <label className="mt-3 flex items-center justify-between">
        <span>Bật bảo vệ</span>
        <input type="checkbox" checked={s.enabled} onChange={(e) => update({ enabled: e.target.checked })} />
      </label>
      <div className="mt-3 space-y-1">
        {PLATFORMS.map((p) => (
          <label key={p.key} className="flex items-center justify-between">
            <span>{p.label}</span>
            <input type="checkbox" checked={s.platforms[p.key]} onChange={(e) => update({ platforms: { ...s.platforms, [p.key]: e.target.checked } })} />
          </label>
        ))}
      </div>
      <p className="mt-3 text-gray-600">Đã kiểm tra: {stats.checked} · Cảnh báo: {stats.warned}</p>
      <p className="mt-1">
        Máy chủ: {online === null ? 'đang kiểm tra…' : online ? '🟢 hoạt động' : '🔴 không kết nối được'}
      </p>
      <button className="mt-3 text-blue-600 underline" onClick={() => browser.runtime.openOptionsPage()}>Cài đặt chi tiết</button>
    </main>
  );
}
