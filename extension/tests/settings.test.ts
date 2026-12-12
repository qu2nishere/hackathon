import { beforeEach, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import { getSettings, saveSettings } from '@/lib/settings';

beforeEach(() => fakeBrowser.reset());

it('requires fresh consent after upgrading from filtered scanning', async () => {
  await fakeBrowser.storage.local.set({ settings: { consentGiven: true, enabled: true, mode: 'prefilter', analyzeImages: false } });
  expect(await getSettings()).toMatchObject({ consentGiven: false, enabled: false, analyzeImages: false });
  await saveSettings({ consentGiven: true });
  expect(await getSettings()).toMatchObject({ consentGiven: true, enabled: false });
  expect(await getSettings()).not.toHaveProperty('mode');
});

it.each(['http://example.org', 'http://localhost.example.org', 'https://user:pass@example.org', 'file:///tmp'])(
  'rejects unsafe server %s', async (serverUrl) => {
    await expect(saveSettings({ serverUrl })).rejects.toThrow();
  },
);

it('drops Telegram from saved settings and turns Instagram on, keeping the other choices', async () => {
  await fakeBrowser.storage.local.set({ settings: { platforms: { zalo: false, messenger: true, telegram: true, discord: false } } });
  expect((await getSettings()).platforms).toEqual({ zalo: false, messenger: true, instagram: true, discord: false });
});
