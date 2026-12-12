import type { NormalizedMessage, Platform } from '@/lib/types';

export interface PlatformAdapter {
  platform: Platform;
  matches(loc: Location): boolean;
  getMessageContainer(): HTMLElement | null;
  findMessageElements(root: Node): HTMLElement[];
  parse(el: HTMLElement): NormalizedMessage | null;
  /**
   * Local-only identifier of the currently open conversation (e.g. URL pathname or chat header).
   * Used strictly in-memory inside the content script to reset state when switching conversations;
   * NEVER logged, stored, or sent to the server.
   */
  getConversationKey?(): string | null;
}
