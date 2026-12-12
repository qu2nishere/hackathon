import type { NormalizedMessage, Platform } from '@/lib/types';

export interface PlatformAdapter {
  platform: Platform;
  matches(loc: Location): boolean;
  getMessageContainer(): HTMLElement | null;
  findMessageElements(root: Node): HTMLElement[];
  parse(el: HTMLElement): NormalizedMessage | null;
  getBadgeAnchor(el: HTMLElement): HTMLElement;
}
