import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ContentScriptContext } from 'wxt/utils/content-script-context';
import { zaloAdapter as adapter } from '@/content/adapters/zalo';
import { imageOverflow, startObserver } from '@/content/observer';
import type { NormalizedMessage } from '@/lib/types';

const msg = (id: string, text: string, images: number): NormalizedMessage => ({
  id, platform: 'zalo', isIncoming: true, text, links: [], element: document.body,
  images: Array.from({ length: images }, (_, i) => ({ src: `blob:${id}-${i}`, el: null })),
});

it('keeps the photos nearest the line and drops photo-only messages past the limit', () => {
  const list = [msg('t', 'Cac', 0), msg('p1', '', 1), msg('p2', '', 1), msg('p3', '', 1), msg('p4', '', 1), msg('p5', '', 1)];
  expect([...imageOverflow(list)]).toEqual(['p4', 'p5']);
  // a message with text is still sent (its text matters) even past the limit
  expect([...imageOverflow([...list.slice(0, 4), msg('tp', 'xem ảnh', 1)])]).toEqual([]);
  // two photos in one message use two slots
  expect([...imageOverflow([msg('a', '', 2), msg('b', '', 1), msg('c', '', 1)])]).toEqual(['c']);
});

const photo = (qid: string) => `<div class="chat-item"><div class="chat-content"><div class="chat-message" data-component="bubble-message">
  <div data-component="message-content-view"><div class="chatImageMessage--audit" data-id="div_ReceivedMsg_Photo" data-qid="${qid}">
  <img class="zimg-el" data-z-element-type="image" src="blob:https://chat.zalo.me/${qid}" width="300" height="300"></div></div></div></div></div>`;
const text = (qid: string, t: string) => `<div class="chat-item"><div class="chat-content"><div class="chat-message" data-component="bubble-message">
  <div data-component="message-content-view"><div data-id="div_ReceivedMsg_Text" data-qid="${qid}">
  <div data-component="message-text-content"><span class="text">${t}</span></div></div></div></div></div></div>`;

let ctx: ContentScriptContext;
beforeEach(() => {
  vi.useFakeTimers();
  history.pushState({}, '', '/');
  document.body.innerHTML = `<div id="messageViewScroll"><div>${text('q0', 'Cac')}${['q1', 'q2', 'q3', 'q4'].map(photo).join('')}</div></div>`;
  ctx = new ContentScriptContext('content');
});
afterEach(() => {
  ctx.abort();
  vi.useRealTimers();
});

it('sends only the 3 photos nearest the line; unticking one leaves the choice to the user', async () => {
  const handle = startObserver(adapter, ctx, { isActive: () => true });
  await vi.advanceTimersByTimeAsync(400);
  const ids = () => handle.collected().map(m => m.id);
  expect(ids()).toEqual(['q0', 'q1', 'q2', 'q3']);
  expect(handle.total()).toBe(5);
  handle.toggle('q4'); // limit reached: cannot be ticked
  expect(ids()).toEqual(['q0', 'q1', 'q2', 'q3']);
  handle.toggle('q2'); // untick a photo: nothing else gets ticked by itself
  await vi.advanceTimersByTimeAsync(400);
  expect(ids()).toEqual(['q0', 'q1', 'q3']);
  handle.toggle('q4'); // a free slot: the user picks which photo
  await vi.advanceTimersByTimeAsync(400);
  expect(ids()).toEqual(['q0', 'q1', 'q3', 'q4']);
  handle.toggle('q2'); // full again
  expect(ids()).toEqual(['q0', 'q1', 'q3', 'q4']);
});

it('a new photo arriving when 3 are chosen starts unticked', async () => {
  const handle = startObserver(adapter, ctx, { isActive: () => true });
  await vi.advanceTimersByTimeAsync(400);
  document.querySelector('#messageViewScroll > div')!.insertAdjacentHTML('beforeend', photo('q5'));
  await vi.advanceTimersByTimeAsync(400);
  // the 5 newest are q1 … q5; the 3 photos nearest the line stay chosen, the new one starts unticked
  expect(handle.total()).toBe(5);
  expect(handle.collected().map(m => m.id)).toEqual(['q1', 'q2', 'q3']);
});
