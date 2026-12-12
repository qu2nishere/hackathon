/** One Zalo message (structure of chat.zalo.me, see tests/fixtures/zalo.html). */
export function zaloRow(qid: string, html: string, incoming = true): string {
  const who = incoming ? 'ReceivedMsg' : 'SentMsg';
  return `<div class="chat-item${incoming ? '' : ' me'}"><div class="chat-content"><div class="chat-message" data-component="bubble-message">`
    + `<div data-component="message-content-view"><div data-id="div_${who}_Text" data-qid="${qid}">`
    + `<div data-component="message-text-content"><span class="text">${html}</span></div></div></div></div></div></div>`;
}
