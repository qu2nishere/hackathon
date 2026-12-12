import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ContentScriptContext } from 'wxt/utils/content-script-context';
import { zaloAdapter as adapter } from '@/content/adapters/zalo';
import { startObserver } from '@/content/observer';
import { zaloRow } from './zaloRow';

let ctx: ContentScriptContext;
beforeEach(() => {
  vi.useFakeTimers();
  history.pushState({}, '', '/');
  document.body.innerHTML = '<div id="messageViewScroll"></div>';
  ctx = new ContentScriptContext('content');
});
afterEach(() => {
  ctx.abort();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function observe(active: boolean) {
  const onMessages = vi.fn();
  const onPreview = vi.fn();
  const parse = vi.spyOn(adapter, 'parse');
  startObserver(adapter, ctx, { isActive: () => active, onMessages, onPreview });
  return { onMessages, onPreview, parse };
}

it('does not parse or preview when off', async () => {
  adapter.getMessageContainer()!.innerHTML = zaloRow('1', 'hi');
  const hooks = observe(false);
  await vi.advanceTimersByTimeAsync(350);
  expect(hooks.parse).not.toHaveBeenCalled();
  expect(hooks.onPreview).not.toHaveBeenCalled();
});

it('never previews outgoing messages as a fallback', async () => {
  adapter.getMessageContainer()!.innerHTML = zaloRow('1', 'hi', false);
  const hooks = observe(true);
  await vi.advanceTimersByTimeAsync(350);
  expect(hooks.onPreview).not.toHaveBeenCalled();
  expect(hooks.onMessages).not.toHaveBeenCalled();
});

it('caps the initial scan at 50 and preserves line breaks and short messages', async () => {
  adapter.getMessageContainer()!.innerHTML = Array.from({ length: 60 }, (_, i) =>
    zaloRow(String(i), ' a  <br>b ')).join('');
  const hooks = observe(true);
  await vi.advanceTimersByTimeAsync(350);
  expect(hooks.onMessages.mock.calls[0]?.[0]).toHaveLength(50);
  expect(hooks.onPreview).toHaveBeenCalledWith(expect.objectContaining({ id: '59', text: 'a  \nb' }));
});
