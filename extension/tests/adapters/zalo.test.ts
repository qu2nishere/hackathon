import { beforeEach, expect, it } from 'vitest';
import { zaloAdapter as adapter } from '@/content/adapters/zalo';
import fixture from '../fixtures/zalo.html?raw';

const parsed = () => adapter.findMessageElements(adapter.getMessageContainer()!).map(m => adapter.parse(m));

beforeEach(() => {
  document.body.innerHTML = fixture;
});

it('reads each message once, not the bubble and its content view twice', () => {
  expect(parsed()).toHaveLength(5);
});

it('keeps only the message text: no reaction codes, no send time, no info card', () => {
  const texts = parsed().map(m => m?.text ?? null);
  expect(texts[0]).toBe('Chúc mừng bạn trúng thưởng, xem tại https://qua-tang-abc.xyz/nhan');
  for (const t of texts) {
    expect(t ?? '').not.toMatch(/strong|heart|:-h|:-\(\(|21:48|Xem thông tin|Hôm nay/);
  }
  // photo messages have no text at all
  expect(texts[1]).toBe('');
  expect(texts[4]).toBe('');
});

it('takes the photos of each message once, never the avatar or the reaction icons', () => {
  const imgs = parsed().map(m => m?.images.map(i => i.src) ?? []);
  expect(imgs).toEqual([
    [], ['blob:https://chat.zalo.me/p1'], ['blob:https://chat.zalo.me/p2'], [], ['blob:https://chat.zalo.me/p3'],
  ]);
  expect(imgs.flat().some(s => s.includes('ava-talk') || s.includes('react'))).toBe(false);
});

it('tells received from own messages', () => {
  const ms = parsed();
  expect(ms.map(m => m?.isIncoming)).toEqual([true, true, true, false, true]);
  // a link written as plain text stays in the text: the server extracts it (link_extract.py)
  expect(new Set(ms.map(m => m?.id)).size).toBe(5);
});

it('does not guess "incoming" for a bubble Zalo did not mark as received', () => {
  document.querySelectorAll('[data-id*="ReceivedMsg"]').forEach(n => n.setAttribute('data-id', 'div_Unknown'));
  expect(parsed().every(m => !m?.isIncoming)).toBe(true);
});
