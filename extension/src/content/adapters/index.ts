import { discordAdapter } from './discord';
import { instagramAdapter } from './instagram';
import { messengerAdapter } from './messenger';
import type { PlatformAdapter } from './types';
import { zaloAdapter } from './zalo';

const ADAPTERS: PlatformAdapter[] = [discordAdapter, instagramAdapter, zaloAdapter, messengerAdapter];

export function pickAdapter(loc: Location): PlatformAdapter | null {
  return ADAPTERS.find((a) => a.matches(loc)) ?? null;
}
