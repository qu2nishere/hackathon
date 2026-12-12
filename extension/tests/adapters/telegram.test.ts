import { beforeEach, describe, expect, it } from 'vitest';
import { telegramAdapter } from '@/content/adapters/telegram';

const FIXTURE_K = `
<div class="bubbles-inner">
  <div class="bubble is-in" data-mid="101"><div class="message">Vào vietcornbank.top xác minh gấp<span class="time">10:01</span></div></div>
  <div class="bubble is-out" data-mid="102"><div class="message">ok</div></div>
</div>`;

describe('telegram adapter (Web K)', () => {
  beforeEach(() => {
    document.body.innerHTML = FIXTURE_K;
    window.history.pushState({}, '', '/k/');
  });
  it('parse tin đến, bỏ giờ gửi, giữ link dạng chữ', () => {
    const [incoming, outgoing] = telegramAdapter.findMessageElements(document.body);
    const m = telegramAdapter.parse(incoming!)!;
    expect(m.isIncoming).toBe(true);
    expect(m.text).toBe('Vào vietcornbank.top xác minh gấp');
    expect(m.links).toEqual([]);
    expect(telegramAdapter.parse(outgoing!)!.isIncoming).toBe(false);
  });
});

it('distinguishes outgoing messages on Web A', async () => {
  history.pushState({}, '', '/a/');
  document.body.innerHTML = (await import('../fixtures/telegram-a.html?raw')).default;
  const [incoming, outgoing] = telegramAdapter.findMessageElements(telegramAdapter.getMessageContainer()!);
  expect(telegramAdapter.parse(incoming!)).toMatchObject({ text: 'A  B', isIncoming: true });
  expect(telegramAdapter.parse(outgoing!)?.isIncoming).toBe(false);
});
