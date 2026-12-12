import { isValidServerUrl } from './serverUrl';
import { DEFAULT_SERVER_URL } from './constants';
import type { Platform } from './types';

export interface Settings {
  consentGiven: boolean;
  enabled: boolean;
  platforms: Record<Platform, boolean>;
  serverUrl: string;
  analyzeImages: boolean;
  feedbackIncludeText: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  consentGiven: false,
  enabled: false,
  platforms: { zalo: true, messenger: true, instagram: true, discord: true },
  serverUrl: DEFAULT_SERVER_URL,
  analyzeImages: true,
  feedbackIncludeText: false,
};

const KEY = 'settings';

function merge(stored: Partial<Settings> | undefined): Settings {
  // Earlier versions obtained permission for a smaller set of messages.
  const next = { ...DEFAULT_SETTINGS, ...stored };
  if (stored && 'mode' in stored) {
    Reflect.deleteProperty(next, 'mode');
    next.consentGiven = false;
    next.enabled = false;
  }
  // Removed option: own messages are never collected.
  Reflect.deleteProperty(next, 'scanOwnMessages');
  return {
    ...next,
    // Only current platforms: a removed one (Telegram until v0.1.x) must not linger in saved settings.
    platforms: Object.fromEntries(
      (Object.keys(DEFAULT_SETTINGS.platforms) as Platform[]).map((p) => [p, stored?.platforms?.[p] ?? DEFAULT_SETTINGS.platforms[p]]),
    ) as Settings['platforms'],
  };
}

export async function getSettings(): Promise<Settings> {
  const r = await browser.storage.local.get(KEY);
  return merge(r[KEY] as Partial<Settings> | undefined);
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = merge({ ...(await getSettings()), ...patch });
  if (patch.serverUrl !== undefined && !isValidServerUrl(patch.serverUrl)) {
    throw new Error('Địa chỉ máy chủ không hợp lệ.');
  }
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

export function canScan(s: Settings, platform: Platform): boolean {
  return s.consentGiven && s.enabled && s.platforms[platform] === true;
}
