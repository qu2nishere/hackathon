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

it("keeps the links written in the text, not the attachment's own link", () => {
  document.body.innerHTML = `
    <section aria-label="User area"><div class="panelTitleContainer_x">Me</div></section>
    <ol data-list-id="chat-messages">
      <li id="chat-messages-9"><span id="message-username-9">Account B</span>
        <div id="message-content-9">xem <a href="https://qua-tang-abc.xyz/nhan">qua-tang-abc.xyz/nhan</a></div>
        <div class="imageWrapper_x"><a href="https://cdn.discordapp.com/attachments/1/2/poster.png">
          <img src="https://media.discordapp.net/attachments/1/2/poster.png?width=400" width="400" height="300" alt=""></a></div>
        <article class="embed_x"><a href="https://example.org/preview">preview</a></article>
      </li>
    </ol>`;
  const m = adapter.parse(adapter.findMessageElements(adapter.getMessageContainer()!)[0]!)!;
  expect(m.links).toEqual(['https://qua-tang-abc.xyz/nhan']);
  expect(m.images.map(i => i.src)).toEqual(['https://media.discordapp.net/attachments/1/2/poster.png?width=400']);
});

it('a photo-only message has no links', () => {
  document.body.innerHTML = `
    <section aria-label="User area"><div class="panelTitleContainer_x">Me</div></section>
    <ol data-list-id="chat-messages"><li id="chat-messages-10"><span id="message-username-10">Account B</span>
      <a href="https://cdn.discordapp.com/attachments/1/3/chart.png"><img src="https://media.discordapp.net/attachments/1/3/chart.png" width="400" height="300" alt=""></a>
    </li></ol>`;
  const m = adapter.parse(adapter.findMessageElements(adapter.getMessageContainer()!)[0]!)!;
  expect(m).toMatchObject({ text: '', links: [] });
  expect(m.images).toHaveLength(1);
});
