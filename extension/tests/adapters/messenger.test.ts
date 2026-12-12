import { beforeEach, describe, expect, it } from 'vitest';
import { messengerAdapter } from '@/content/adapters/messenger';

const FIXTURE = `
<div role="main">
  <div role="grid" aria-label="Messages in conversation">
    <div role="row">
      <div dir="auto">Chuyển khoản gấp 2tr vào link shopee-quatang.xyz nhé</div>
    </div>
    <div role="row" aria-label="Bạn đã gửi">
      <div dir="auto">Bạn đã gửi</div>
      <div dir="auto">ok để mình xem</div>
    </div>
  </div>
</div>`;

describe('messenger adapter', () => {
  beforeEach(() => {
    document.body.innerHTML = FIXTURE;
  });

  it('khớp cả messenger.com, www.messenger.com và facebook.com/messages', () => {
    expect(messengerAdapter.matches(new URL('https://messenger.com/t/123') as unknown as Location)).toBe(true);
    expect(messengerAdapter.matches(new URL('https://www.messenger.com/t/123') as unknown as Location)).toBe(true);
    expect(messengerAdapter.matches(new URL('https://www.facebook.com/messages/t/123') as unknown as Location)).toBe(true);
    expect(messengerAdapter.matches(new URL('https://www.facebook.com/groups/1') as unknown as Location)).toBe(false);
  });

  it('parse tin nhắn đến, lọc bỏ nhãn hệ thống và lấy link', () => {
    const container = messengerAdapter.getMessageContainer()!;
    const [incoming, outgoing] = messengerAdapter.findMessageElements(container);
    const m1 = messengerAdapter.parse(incoming!)!;
    expect(m1.isIncoming).toBe(true);
    expect(m1.text).toBe('Chuyển khoản gấp 2tr vào link shopee-quatang.xyz nhé');
    expect(m1.links).toEqual(['https://shopee-quatang.xyz/']);

    const m2 = messengerAdapter.parse(outgoing!)!;
    expect(m2.isIncoming).toBe(false);
    expect(m2.text).toBe('ok để mình xem');
  });
});
