import { discordAdapter } from './discord';
import { messengerAdapter } from './messenger';
import { telegramAdapter } from './telegram';
import type { PlatformAdapter } from './types';
import { zaloAdapter } from './zalo';

const ADAPTERS: PlatformAdapter[] = [discordAdapter, telegramAdapter, zaloAdapter, messengerAdapter];

export function pickAdapter(loc: Location): PlatformAdapter | null {
  return ADAPTERS.find((a) => a.matches(loc)) ?? null;
}
