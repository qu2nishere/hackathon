import { expect, it } from 'vitest';
import { discordAdapter as adapter } from '@/content/adapters/discord';
import fixture from '../fixtures/discord.html?raw';

it('handles grouped messages and never assumes an unknown account is incoming', () => {
  document.body.innerHTML = fixture;
  const messages = adapter.findMessageElements(adapter.getMessageContainer()!);
  expect(messages.map(m => adapter.parse(m)?.isIncoming)).toEqual([false, false, true]);
  expect(adapter.parse(messages[2]!)).toMatchObject({ text: ' a  b', links: ['https://example.org/'] });
  document.querySelector('section')!.remove();
  expect(adapter.parse(messages[2]!)?.isIncoming).toBe(false);
});
