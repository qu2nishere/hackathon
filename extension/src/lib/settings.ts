import { DEFAULT_SERVER_URL } from './constants';
import type { Platform } from './types';

export interface Settings {
  consentGiven: boolean;
  enabled: boolean;
  platforms: Record<Platform, boolean>;
  serverUrl: string;
  mode: 'prefilter' | 'all';
  analyzeImages: boolean;
  showSafeBadge: boolean;
  scanOwnMessages: boolean;
  feedbackIncludeText: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  consentGiven: false,
  enabled: false,
  platforms: { zalo: true, messenger: true, telegram: true, discord: true },
  serverUrl: DEFAULT_SERVER_URL,
  mode: 'prefilter',
  analyzeImages: true,
  showSafeBadge: false,
  scanOwnMessages: false,
  feedbackIncludeText: false,
};

const KEY = 'settings';

function merge(stored: Partial<Settings> | undefined): Settings {
  return {
    ...DEFAULT_SETTINGS,
    ...(stored ?? {}),
    platforms: { ...DEFAULT_SETTINGS.platforms, ...(stored?.platforms ?? {}) },
  };
}

export async function getSettings(): Promise<Settings> {
  const r = await browser.storage.local.get(KEY);
  return merge(r[KEY] as Partial<Settings> | undefined);
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = merge({ ...(await getSettings()), ...patch });
  await browser.storage.local.set({ [KEY]: next });
  return next;
}

export function onSettingsChanged(cb: (s: Settings) => void): () => void {
  const listener: Parameters<typeof browser.storage.onChanged.addListener>[0] = (changes, area) => {
    const change = changes[KEY];
    if (area === 'local' && change) cb(merge(change.newValue as Partial<Settings>));
  };
  browser.storage.onChanged.addListener(listener);
  return () => browser.storage.onChanged.removeListener(listener);
}
