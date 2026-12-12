import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import type { PlatformAdapter } from '@/content/adapters/types';
import { startObserver, textOverflow } from '@/content/observer';
import { MAX_TEXT_LENGTH } from '@/lib/constants';
import type { NormalizedMessage } from '@/lib/types';

const ctx = {
  isInvalid: false,
  setInterval: (fn: () => void, ms: number) => window.setInterval(fn, ms),
  addEventListener: (t: EventTarget, type: string, l: EventListener) => t.addEventListener(type, l),
  onInvalidated: () => undefined,
} as unknown as ContentScriptContext;

const msg = (id: string, text: string): NormalizedMessage => ({
  id, platform: 'messenger', isIncoming: true, text, links: [], images: [], element: document.createElement('div'),
});

it('keeps messages that fit in the character budget, walking from the line down', () => {
  const over = textOverflow([
    msg('a', 'x'.repeat(200)),
    msg('b', 'x'.repeat(MAX_TEXT_LENGTH + 1)), // longer than the limit on its own
    msg('c', 'x'.repeat(250)), // 200 + 1 + 250 = 451
    msg('d', 'x'.repeat(60)), // 451 + 1 + 60 = 512 > 500
    msg('e', 'x'.repeat(48)), // 451 + 1 + 48 = 500 fits exactly
  ]);
  expect([...over]).toEqual(['b', 'd']);
});

let container: HTMLElement;
const adapter = (): PlatformAdapter => ({
  platform: 'messenger',
  matches: () => true,
  getMessageContainer: () => container,
  findMessageElements: (root) => [...(root as HTMLElement).querySelectorAll<HTMLElement>('.msg')],
  parse: (el) => (el.dataset.text ? { ...msg(el.dataset.id!, el.dataset.text), element: el } : null),
});
const add = (id: string, text: string) => {
  const el = document.createElement('div');
  el.className = 'msg';
  el.dataset.id = id;
  el.dataset.text = text;
  container.appendChild(el);
};

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '';
  container = document.createElement('div');
  document.body.appendChild(container);
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

it('never ticks a message over the limit, flags it right away and lets the user pick instead', async () => {
  add('m1', 'chào bạn');
  add('m2', 'x'.repeat(MAX_TEXT_LENGTH + 20));
  add('m3', 'y'.repeat(300));
  add('m4', 'z'.repeat(250)); // 9 + 1 + 300 + 1 + 250 > 500
  const handle = startObserver(adapter(), ctx, { isActive: () => true });
  await vi.advanceTimersByTimeAsync(350);
  const ids = () => handle.collected().map((m) => m.id);
  expect(ids()).toEqual(['m1', 'm3']);
  expect(handle.overLimit()).toBe(2);

  handle.toggle('m2'); // too long: can never be ticked
  handle.toggle('m4'); // would go over: cannot be ticked while m3 is chosen
  expect(ids()).toEqual(['m1', 'm3']);

  handle.toggle('m3'); // untick: nothing is ticked by itself
  expect(ids()).toEqual(['m1']);
  expect(handle.overLimit()).toBe(1);
  handle.toggle('m4'); // now it fits
  expect(ids()).toEqual(['m1', 'm4']);

  handle.setMode('custom');
  handle.toggle('m2');
  expect(handle.collected()).toEqual([]);
  expect(handle.overLimit()).toBe(1);
});
