import { beforeEach, expect, it } from 'vitest';
import { pickAdapter } from '@/content/adapters';
import { instagramAdapter as adapter } from '@/content/adapters/instagram';
import fixture from '../fixtures/instagram.html?raw';

const at = (url: string) => new URL(url) as unknown as Location;
const parsed = () => adapter.findMessageElements(adapter.getMessageContainer()!).map(el => adapter.parse(el));

beforeEach(() => {
  document.body.innerHTML = fixture;
});

it('reads only the Direct inbox of instagram.com', () => {
  expect(adapter.matches(at('https://www.instagram.com/direct/t/123/'))).toBe(true);
  expect(adapter.matches(at('https://www.instagram.com/direct/inbox/'))).toBe(true);
  expect(adapter.matches(at('https://www.instagram.com/p/abc/'))).toBe(false); // posts, reels, profiles: no
  expect(pickAdapter(at('https://www.instagram.com/direct/t/123/'))?.platform).toBe('instagram');
  expect(pickAdapter(at('https://www.instagram.com/explore/'))).toBeNull();
});

it('reads the conversation only, never the inbox list, notes, header or composer', () => {
  const container = adapter.getMessageContainer()!;
  expect(container.getAttribute('data-pagelet')).toBe('IGDMessagesList');
  const all = parsed().map(m => m?.text ?? '').join('\n');
  expect(all).not.toMatch(/Dương Trọng Khang|Your note|Drop a song|Bill/);
});

it('keeps only the bubble text: no reactions, action buttons, dates or "replied to" lines', () => {
  const texts = parsed().map(m => m?.text ?? null);
  expect(texts).toEqual([
    'Chúc mừng bạn trúng thưởng, nạp 50k phí nhận quà', 'Mong k ai toả', '', 'Vũ khí hoá học mà',
    null, // the quoted message of a reply has no bubble of its own
    'ok luôn',
    'Hữu duyên online hí hí, xem qua-tang-abc.xyz/nhan', // "Story unavailable" of the story preview is left out
  ]);
});

it('tells the other side from own messages by the avatar slot', () => {
  expect(parsed().map(m => m?.isIncoming ?? null)).toEqual([true, true, true, false, null, false, true]);
});

it('takes photos in a message, never the avatar', () => {
  const imgs = parsed().map(m => m?.images.map(i => i.src) ?? []);
  expect(imgs[2]).toEqual(['https://scontent-hkg1-1.cdninstagram.com/v/poster.jpg']);
  expect(imgs.flat().some(s => s.includes('ava.jpg'))).toBe(false);
  expect(parsed()[2]).toMatchObject({ platform: 'instagram', isIncoming: true });
});

it("keeps the sender's links, not Instagram's own story or post links", () => {
  const story = parsed().at(-1)!;
  expect(story).toMatchObject({ isIncoming: true, text: 'Hữu duyên online hí hí, xem qua-tang-abc.xyz/nhan' });
  // l.instagram.com wrapper unwrapped; the story link of the reply preview is left out
  expect(story.links).toEqual(['https://qua-tang-abc.xyz/nhan']);
  // the story preview picture is inside an instagram.com link: not a photo of the message
  expect(story.images).toEqual([]);
  expect(parsed().flatMap(m => m?.links ?? []).some(u => u.includes('instagram.com'))).toBe(false);
});
