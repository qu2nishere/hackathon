import { afterEach, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import { telegramAdapter } from '@/content/adapters/telegram';
import { prepareCollected, prepareMessage } from '@/content/pipeline';
import { DEFAULT_SETTINGS } from '@/lib/settings';

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

it('collects the original content with no DOM identifiers and never contacts the server or touches the chat DOM', async () => {
  history.pushState({}, '', '/k/');
  document.body.innerHTML = '<div class="bubble is-in" data-mid="111"><div class="message"> a  </div></div>';
  const msg = telegramAdapter.parse(document.body.firstElementChild as HTMLElement)!;
  const settings = { ...DEFAULT_SETTINGS, consentGiven: true, enabled: true };
  const send = vi.spyOn(fakeBrowser.runtime, 'sendMessage');
  const payload = await prepareMessage(msg, settings);
  expect(payload).toEqual({ text: ' a  ', links: [], images: [], platform: 'telegram', lang: 'vi', client: { version: '0.1.0' } });
  expect(send).not.toHaveBeenCalled();
  expect(msg.element.querySelector('[class^="scamshield"]')).toBeNull();
  expect(msg.element.style.outline).toBe('');
});

it('never collects own messages', async () => {
  history.pushState({}, '', '/k/');
  document.body.innerHTML = '<div class="bubble is-out" data-mid="112"><div class="message">hi</div></div>';
  const msg = telegramAdapter.parse(document.body.firstElementChild as HTMLElement)!;
  const settings = { ...DEFAULT_SETTINGS, consentGiven: true, enabled: true };
  expect(await prepareMessage(msg, settings)).toBeNull();
});

it('merges collected messages from the green line down, in order, and drops own messages', async () => {
  history.pushState({}, '', '/k/');
  document.body.innerHTML = [
    '<div class="bubble is-in" data-mid="1"><div class="message">tin 1</div></div>',
    '<div class="bubble is-out" data-mid="2"><div class="message">của tôi</div></div>',
    '<div class="bubble is-in" data-mid="3"><div class="message">tin 3</div></div>',
  ].join('');
  const msgs = [...document.body.children].map((el) => telegramAdapter.parse(el as HTMLElement)!);
  const settings = { ...DEFAULT_SETTINGS, consentGiven: true, enabled: true };
  const data = await prepareCollected(msgs, settings);
  expect(data?.payload.text).toBe('tin 1\ntin 3');
  expect(data?.count).toBe(2);
});
