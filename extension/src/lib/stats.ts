// stats.ts — thống kê trong phiên, hiển thị ở Side Panel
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

export function onStatsChanged(cb: (s: Stats) => void): () => void {
  const listener: Parameters<typeof browser.storage.onChanged.addListener>[0] = (changes, area) => {
    const change = changes[KEY];
    if (area === 'session' && change?.newValue) cb(change.newValue as Stats);
  };
  browser.storage.onChanged.addListener(listener);
  return () => browser.storage.onChanged.removeListener(listener);
}
