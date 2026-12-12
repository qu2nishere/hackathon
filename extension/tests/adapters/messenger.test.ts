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

  it('parse tin nhắn đến, lọc bỏ nhãn hệ thống và giữ link dạng chữ', () => {
    const container = messengerAdapter.getMessageContainer()!;
    const [incoming, outgoing] = messengerAdapter.findMessageElements(container);
    const m1 = messengerAdapter.parse(incoming!)!;
    expect(m1.isIncoming).toBe(true);
    expect(m1.text).toBe('Chuyển khoản gấp 2tr vào link shopee-quatang.xyz nhé');
    expect(m1.links).toEqual([]);

    const m2 = messengerAdapter.parse(outgoing!)!;
    expect(m2.isIncoming).toBe(false);
    expect(m2.text).toBe('ok để mình xem');
  });

  it('bắt được tin nhắn chỉ có ảnh trong [role="row"] và bỏ qua avatar nhỏ', () => {
    document.body.innerHTML = `
      <div role="main">
        <div role="grid">
          <div role="row">
            <img src="https://scontent.fbcdn.net/avatar.jpg" width="28" height="28" />
            <a href="#"><img src="blob:https://www.facebook.com/e2ee-photo-1" width="320" height="240" /></a>
          </div>
        </div>
      </div>`;
    const container = messengerAdapter.getMessageContainer()!;
    const [row] = messengerAdapter.findMessageElements(container);
    const parsed = messengerAdapter.parse(row!)!;
    expect(parsed.isIncoming).toBe(true);
    expect(parsed.text).toBe('');
    expect(parsed.images).toHaveLength(1);
    expect(parsed.images[0]!.src).toBe('blob:https://www.facebook.com/e2ee-photo-1');
  });

  it('bắt được tin nhắn chỉ có ảnh ở giao diện E2EE khi [role="presentation"] bọc chung cả chữ lẫn ảnh', () => {
    document.body.innerHTML = `
      <div role="main">
        <div role="grid">
          <div role="presentation">
            <div dir="auto">hello</div>
            <div>
              <img src="blob:https://www.facebook.com/e2ee-photo-2" width="360" height="360" />
            </div>
          </div>
        </div>
      </div>`;
    const container = messengerAdapter.getMessageContainer()!;
    const els = messengerAdapter.findMessageElements(container);
    expect(els).toHaveLength(2);
    const latest = messengerAdapter.parse(els.at(-1)!)!;
    expect(latest.text).toBe('');
    expect(latest.images).toHaveLength(1);
    expect(latest.images[0]!.src).toBe('blob:https://www.facebook.com/e2ee-photo-2');
  });
});
