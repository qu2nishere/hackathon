import { afterEach, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import { zaloAdapter } from '@/content/adapters/zalo';
import { prepareCollected, prepareMessage } from '@/content/pipeline';
import { DEFAULT_SETTINGS } from '@/lib/settings';
import { zaloRow } from './zaloRow';

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

it('collects the original content with no DOM identifiers and never contacts the server or touches the chat DOM', async () => {
  document.body.innerHTML = zaloRow('111', ' a  ');
  const msg = zaloAdapter.parse(document.querySelector<HTMLElement>('[data-component="message-content-view"]')!)!;
  const settings = { ...DEFAULT_SETTINGS, consentGiven: true, enabled: true };
  const send = vi.spyOn(fakeBrowser.runtime, 'sendMessage');
  const payload = await prepareMessage(msg, settings);
  expect(payload).toEqual({ text: 'a', links: [], images: [], platform: 'zalo', lang: 'vi', client: { version: '0.1.0' } });
  expect(send).not.toHaveBeenCalled();
  expect(msg.element.querySelector('[class^="scamshield"]')).toBeNull();
  expect(msg.element.style.outline).toBe('');
});

it('never collects own messages', async () => {
  document.body.innerHTML = zaloRow('112', 'hi', false);
  const msg = zaloAdapter.parse(document.querySelector<HTMLElement>('[data-component="message-content-view"]')!)!;
  const settings = { ...DEFAULT_SETTINGS, consentGiven: true, enabled: true };
  expect(await prepareMessage(msg, settings)).toBeNull();
});

it('merges collected messages from the green line down, in order, and drops own messages', async () => {
  document.body.innerHTML = [zaloRow('1', 'tin 1'), zaloRow('2', 'của tôi', false), zaloRow('3', 'tin 3')].join('');
  const msgs = [...document.querySelectorAll<HTMLElement>('[data-component="message-content-view"]')]
    .map((el) => zaloAdapter.parse(el)!);
  const settings = { ...DEFAULT_SETTINGS, consentGiven: true, enabled: true };
  const data = await prepareCollected(msgs, settings);
  expect(data?.payload.text).toBe('tin 1\ntin 3');
  expect(data?.count).toBe(2);
});

it('keeps at most five incoming messages and the last 500 code points including separators', async () => {
  const settings = { ...DEFAULT_SETTINGS, consentGiven: true, enabled: true };
  const msgs = Array.from({ length: 12 }, (_, i) => ({
    platform: 'zalo' as const, id: String(i), text: String(i), isIncoming: true,
    images: [], links: [], element: document.createElement('div'),
  }));
  const short = await prepareCollected(msgs, settings);
  expect(short?.count).toBe(5);
  expect(short?.payload.text).toBe('7\n8\n9\n10\n11');
  expect(short?.textTruncated).toBe(false);
  msgs[10]!.text = '🙂'.repeat(497);
  const exact = await prepareCollected(msgs.slice(-2), settings);
  expect(exact?.payload.text).toBe('🙂'.repeat(497) + '\n11');
  expect(exact?.textTruncated).toBe(false);
  msgs[10]!.text = '🙂'.repeat(500);
  const long = await prepareCollected(msgs, settings);
  expect(long?.payload.text).toBe('🙂'.repeat(497) + '\n11');
  expect(long?.textTruncated).toBe(true);
  expect(Array.from(long!.payload.text)).toHaveLength(500);
});
