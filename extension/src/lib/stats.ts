// stats.ts — thống kê trong phiên, hiển thị ở popup
const KEY = 'stats';
export interface Stats { checked: number; warned: number }

export async function getStats(): Promise<Stats> {
  const r = await browser.storage.session.get(KEY);
  return (r[KEY] as Stats | undefined) ?? { checked: 0, warned: 0 };
}

export async function bumpStats(warned: boolean): Promise<Stats> {
  const s = await getStats();
  const next = { checked: s.checked + 1, warned: s.warned + (warned ? 1 : 0) };
  await browser.storage.session.set({ [KEY]: next });
  await browser.action.setBadgeText({ text: next.warned ? String(next.warned) : '' });
  await browser.action.setBadgeBackgroundColor({ color: '#dc2626' });
  return next;
}
