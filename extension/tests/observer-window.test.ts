import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import type { PlatformAdapter } from '@/content/adapters/types';
import { pickStartIndex, startObserver } from '@/content/observer';
import type { NormalizedMessage } from '@/lib/types';

function createMockCtx(): ContentScriptContext {
  const cleanups: Array<() => void> = [];
  return {
    isInvalid: false,
    setInterval: (fn: () => void, ms: number) => window.setInterval(fn, ms),
    addEventListener: (target: EventTarget, type: string, listener: EventListener) => {
      target.addEventListener(type, listener);
      cleanups.push(() => target.removeEventListener(type, listener));
    },
    onInvalidated: (cb: () => void) => cleanups.push(cb),
  } as unknown as ContentScriptContext;
}

function createFakeAdapter(container: HTMLElement): PlatformAdapter {
  return {
    platform: 'messenger',
    matches: () => true,
    getMessageContainer: () => container,
    findMessageElements: (root) => {
      if (!(root instanceof HTMLElement)) return [];
      const out = root.matches('.msg') ? [root] : [];
      root.querySelectorAll<HTMLElement>('.msg').forEach((el) => out.push(el));
      return out;
    },
    parse: (el): NormalizedMessage | null => {
      const text = el.dataset.text ?? '';
      if (!text) return null;
      const img = el.querySelector('img');
      return {
        id: el.dataset.id ?? text,
        platform: 'messenger',
        isIncoming: el.dataset.own !== '1',
        text,
        links: [],
        images: img ? [{ src: img.src, el: img }] : [],
        element: el,
      };
    },
  };
}

function makeMsg(i: number, own = false): HTMLElement {
  const msg = document.createElement('div');
  msg.className = 'msg';
  msg.dataset.id = `msg-${i}`;
  msg.dataset.text = `Nội dung ${i}`;
  if (own) msg.dataset.own = '1';
  return msg;
}

describe('pickStartIndex', () => {
  it('bắt đầu từ tin thứ 5 tính từ mới nhất', () => {
    expect(pickStartIndex(65)).toBe(60);
    expect(pickStartIndex(4)).toBe(0);
  });
});

describe('startObserver với giới hạn 5 tin đến', () => {
  let container: HTMLElement;
  let scanned: string[];

  const start = () =>
    startObserver(createFakeAdapter(container), createMockCtx(), {
      isActive: () => true,
      onMessages: (msgs) => scanned.push(...msgs.map((m) => m.id)),
    });

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
    container = document.createElement('div');
    document.body.appendChild(container);
    scanned = [];
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('quét đúng 5 tin mới nhất, mới nhất trước, và gắn vạch xanh', () => {
    for (let i = 1; i <= 70; i++) container.appendChild(makeMsg(i));
    start();
    vi.advanceTimersByTime(350);
    expect(scanned).toHaveLength(5);
    expect(scanned[0]).toBe('msg-70');
    expect(scanned.at(-1)).toBe('msg-66');
    expect(document.body.querySelector('[data-scamshield-scan-line="start"]')).not.toBeNull();
  });

  it('không quét lại tin đã gửi khi DOM thay đổi không liên quan', async () => {
    for (let i = 1; i <= 5; i++) container.appendChild(makeMsg(i));
    start();
    vi.advanceTimersByTime(350);
    expect(scanned).toHaveLength(5);

    // Avatar "đã xem" / reaction thay đổi liên tục trong hàng tin
    const avatar = document.createElement('img');
    avatar.src = 'https://example.com/seen-1.png';
    container.querySelector('.msg')!.appendChild(document.createElement('span'));
    container.appendChild(avatar);
    await vi.advanceTimersByTimeAsync(350);
    avatar.src = 'https://example.com/seen-2.png';
    await vi.advanceTimersByTimeAsync(350);
    expect(scanned).toHaveLength(5);
  });

  it('tin mới đến bên dưới được quét, tin cũ nạp thêm phía trên vạch thì bỏ qua', async () => {
    for (let i = 1; i <= 60; i++) container.appendChild(makeMsg(i));
    start();
    vi.advanceTimersByTime(350);
    expect(scanned).toHaveLength(5);
    scanned = [];

    // Người dùng kéo lên → ứng dụng chat nạp thêm tin cũ ở đầu
    for (let i = 0; i > -20; i--) container.prepend(makeMsg(i));
    // Tin mới đến ở cuối
    container.appendChild(makeMsg(61));
    await vi.advanceTimersByTimeAsync(350);
    expect(scanned).toEqual(['msg-61']);
  });

  it('giữ nguyên danh sách đã thu khi ứng dụng gỡ/gắn lại hàng tin lúc cuộn', async () => {
    for (let i = 1; i <= 60; i++) container.appendChild(makeMsg(i));
    const handle = start();
    vi.advanceTimersByTime(350);
    expect(handle.collected().map((m) => m.id)).toEqual(Array.from({ length: 5 }, (_, i) => `msg-${i + 56}`));

    // Cuộn lên: ứng dụng gỡ 30 tin cuối khỏi DOM và nạp tin cũ phía trên
    [...container.querySelectorAll('.msg')].slice(-30).forEach((el) => el.remove());
    for (let i = 0; i > -10; i--) container.prepend(makeMsg(i));
    await vi.advanceTimersByTimeAsync(350);
    expect(handle.collected()).toHaveLength(5);
    expect(handle.collected()[0]!.id).toBe('msg-56');

    // Cuộn xuống lại: tin được vẽ lại (phần tử mới, cùng nội dung) không bị thu trùng, tin mới nối cuối
    for (let i = 31; i <= 61; i++) container.appendChild(makeMsg(i));
    await vi.advanceTimersByTimeAsync(350);
    const ids = handle.collected().map((m) => m.id);
    expect(ids).toHaveLength(5);
    expect(ids[0]).toBe('msg-57');
    expect(ids.at(-1)).toBe('msg-61');
  });

  it('kéo vạch xanh lên thì thu thêm tin ở giữa, kéo xuống thì bỏ tin phía trên', async () => {
    for (let i = 1; i <= 60; i++) {
      const m = makeMsg(i);
      m.getBoundingClientRect = () => ({ top: i * 20, height: 20, bottom: i * 20 + 20, left: 0, right: 100, width: 100 }) as DOMRect;
      container.appendChild(m);
    }
    const handle = start();
    vi.advanceTimersByTime(350);
    expect(handle.collected()[0]!.id).toBe('msg-56');

    // Kéo lên xa: vạch nằm ngay trên msg-6, chọn 5 tin ngay dưới vạch (msg-6 … msg-10)
    handle.moveStartTo(6 * 20 + 5);
    expect(handle.collected().map(m => m.id)).toEqual(Array.from({ length: 5 }, (_, k) => `msg-${6 + k}`));
    expect(container.querySelector('[data-scamshield-scan-line]')?.nextElementSibling?.getAttribute('data-id')).toBe('msg-6');

    handle.moveStartTo(56 * 20 + 5);
    expect(handle.collected().map(m => m.id)).toEqual(['msg-56', 'msg-57', 'msg-58', 'msg-59', 'msg-60']);
    // Kéo lên 1 tin liền kề (msg-55) cũng phải dịch vạch lên ngay phía trên msg-55
    handle.moveStartTo(55 * 20 + 5);
    expect(handle.collected().map(m => m.id)).toEqual(['msg-55', 'msg-56', 'msg-57', 'msg-58', 'msg-59']);
    expect(container.querySelector('[data-scamshield-scan-line]')?.nextElementSibling?.getAttribute('data-id')).toBe('msg-55');
    handle.moveStartTo(53 * 20 + 5);
    expect(handle.collected()).toHaveLength(5);
    expect(handle.collected()[0]!.id).toBe('msg-53');
  });

  it('kéo vạch lên 2 tin: 2 tin mới dưới vạch được tick, 2 tin xa nhất (vị trí 4, 5) mất tick', async () => {
    for (let i = 1; i <= 30; i++) {
      const m = makeMsg(i);
      m.getBoundingClientRect = () => ({ top: i * 20, height: 20, bottom: i * 20 + 20, left: 0, right: 100, width: 100 }) as DOMRect;
      container.appendChild(m);
    }
    const handle = start();
    await vi.advanceTimersByTimeAsync(350);
    const ids = () => handle.collected().map(m => m.id);
    expect(ids()).toEqual(Array.from({ length: 5 }, (_, k) => `msg-${26 + k}`)); // vị trí 1..5 = msg-26 … msg-30

    handle.moveStartTo(24 * 20 + 5); // đẩy vạch lên trên 2 tin (msg-24, msg-25)
    expect(ids()).toEqual(Array.from({ length: 5 }, (_, k) => `msg-${24 + k}`)); // msg-29, msg-30 mất tick
    expect(container.querySelector('[data-scamshield-scan-line]')?.nextElementSibling?.getAttribute('data-id')).toBe('msg-24');
    expect(container.querySelectorAll('[data-scamshield-mark]')).toHaveLength(7); // 5 tick + 2 ô ngoài giới hạn

    handle.toggle('msg-30'); // ngoài 5 tin dưới vạch: không tick được
    expect(ids()).toHaveLength(5);
    expect(ids()).not.toContain('msg-30');
    handle.toggle('msg-25'); // bỏ một tin trong 5: tin ngoài giới hạn không tự được chọn
    expect(ids()).toHaveLength(4);
    expect(ids()).not.toContain('msg-29');

    // tin mới đến khi vạch đã được kéo: vạch đứng yên, tin mới nằm ngoài 10 tin nên không được chọn
    scanned = [];
    const m31 = makeMsg(31);
    m31.getBoundingClientRect = () => ({ top: 31 * 20, height: 20, bottom: 640, left: 0, right: 100, width: 100 }) as DOMRect;
    container.appendChild(m31);
    await vi.advanceTimersByTimeAsync(350);
    expect(scanned).toEqual([]);
    expect(ids()[0]).toBe('msg-24');
    expect(ids()).not.toContain('msg-31');

    // kéo vạch xuống lại sát cuối: 5 tin mới nhất được chọn
    handle.moveStartTo(27 * 20 + 5);
    expect(ids()).toEqual(Array.from({ length: 5 }, (_, k) => `msg-${27 + k}`));
  });

  it('keeps the latest five incoming messages across a burst, ignoring outgoing messages', async () => {
    for (let i = 1; i <= 24; i++) container.appendChild(makeMsg(i, i % 2 === 0));
    const handle = start();
    await vi.advanceTimersByTimeAsync(350);
    expect(handle.total()).toBe(5);
    expect(handle.collected()[0]!.id).toBe('msg-15');
    scanned = [];
    for (let i = 25; i <= 39; i++) container.appendChild(makeMsg(i));
    await vi.advanceTimersByTimeAsync(350);
    expect(scanned).toHaveLength(5);
    expect(handle.total()).toBe(5);
    expect(handle.collected()[0]!.id).toBe('msg-35');
    // Chế độ mặc định (Tin nhắn gần nhất): hiện cả vạch xanh lẫn 5 bong bóng tick xanh lá
    expect(container.querySelector('[data-scamshield-scan-line="start"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-scamshield-mark]')).toHaveLength(5);
    handle.toggle('msg-29');
    expect(handle.collected()).toHaveLength(5);
  });

  it('thả vạch vào tin trùng nội dung thì bám đúng tin được thả, không nhảy sang tin giống nó', () => {
    const rows: HTMLElement[] = [];
    for (let i = 1; i <= 6; i++) {
      const m = makeMsg(i);
      if (i === 2 || i === 5) {
        m.dataset.id = 'dup';
        m.dataset.text = 'Ok';
      }
      m.getBoundingClientRect = () => ({ top: i * 20, height: 20, bottom: i * 20 + 20, left: 0, right: 100, width: 100 }) as DOMRect;
      container.appendChild(m);
      rows.push(m);
    }
    const handle = start();
    vi.advanceTimersByTime(350);
    handle.moveStartTo(5 * 20 + 5); // thả vào tin 5 ("Ok" thứ hai)
    const line = container.querySelector('[data-scamshield-scan-line="start"]');
    expect(line?.nextElementSibling).toBe(rows[4]);
    expect(handle.collected().map((m) => m.id)).toEqual(['dup', 'msg-6']);
  });

  it('chế độ Tùy chọn: ẩn vạch xanh, hiện bong bóng tick cho tin đến (tối đa 5 tin) và quay về Tin nhắn gần nhất thì hiện lại vạch xanh', async () => {
    container.appendChild(makeMsg(1));
    container.appendChild(makeMsg(2, true));
    container.appendChild(makeMsg(3));
    const handle = start();
    vi.advanceTimersByTime(350);

    // Mặc định: Tin nhắn gần nhất → có cả vạch xanh lẫn vòng tròn tick cho tin đến (không có cho tin của mình)
    expect(container.querySelector('[data-scamshield-scan-line="start"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-scamshield-mark]')).toHaveLength(2);
    expect(container.querySelector('[data-id="msg-2"] [data-scamshield-mark]')).toBeNull();

    // Chuyển sang Tùy chọn → ẩn vạch xanh, giữ vòng tròn tick (ban đầu chưa chọn tin nào)
    handle.setMode('custom');
    expect(container.querySelector('[data-scamshield-scan-line="start"]')).toBeNull();
    const marks = container.querySelectorAll('[data-scamshield-mark]');
    expect(marks).toHaveLength(2);
    expect(handle.collected()).toEqual([]);

    // Tick chọn msg-1 và msg-3
    handle.toggle('msg-1');
    handle.toggle('msg-3');
    expect(handle.collected().map((m) => m.id)).toEqual(['msg-1', 'msg-3']);

    // Bấm ✕ trên Side Panel → bỏ tick tin nguồn; gọi lại không đảo ngược trạng thái
    handle.setIncluded('msg-3', false);
    handle.setIncluded('msg-3', false);
    expect(handle.collected().map((m) => m.id)).toEqual(['msg-1']);

    // Quay về Tin nhắn gần nhất → hiện lại vạch xanh cùng vòng tròn tick và tự nạp tin gần nhất
    handle.setMode('latest');
    expect(container.querySelectorAll('[data-scamshield-mark]')).toHaveLength(2);
    expect(container.querySelector('[data-scamshield-scan-line="start"]')).not.toBeNull();
    expect(handle.collected().map((m) => m.id)).toEqual(['msg-1', 'msg-3']);
  });

  it('chế độ Tùy chọn: giới hạn tối đa 5 tin nhắn và cập nhật trạng thái vòng tròn ngay lập tức khi bấm', () => {
    const attach = HTMLElement.prototype.attachShadow;
    vi.spyOn(HTMLElement.prototype, 'attachShadow').mockImplementation(function (this: HTMLElement, init) {
      return attach.call(this, { ...init, mode: 'open' });
    });
    for (let i = 1; i <= 7; i++) container.appendChild(makeMsg(i));
    const handle = start();
    vi.advanceTimersByTime(350);
    handle.setMode('custom');

    const mark1 = container.querySelector<HTMLElement>('[data-id="msg-1"] [data-scamshield-mark]')!;
    const btn1 = mark1.shadowRoot!.querySelector<HTMLButtonElement>('button.mark')!;
    expect(btn1.getAttribute('aria-checked')).toBe('false');

    // mousedown phải chặn focus chuột để không giữ vòng viền focus sau khi bấm
    const md = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    btn1.dispatchEvent(md);
    expect(md.defaultPrevented).toBe(true);

    // Bấm chọn → đổi trạng thái NGAY LẬP TỨC (không cần chờ 300ms)
    btn1.click();
    expect(btn1.getAttribute('aria-checked')).toBe('true');

    // Chọn đủ 5 tin → tin thứ 6 bị giới hạn (data-limited)
    for (let i = 2; i <= 5; i++) handle.toggle(`msg-${i}`);
    expect(handle.collected()).toHaveLength(5);
    const btn11 = container.querySelector<HTMLElement>('[data-id="msg-6"] [data-scamshield-mark]')!
      .shadowRoot!.querySelector<HTMLButtonElement>('button.mark')!;
    expect(btn11.hasAttribute('data-limited')).toBe(true);
    btn11.click();
    expect(handle.collected()).toHaveLength(5);

    // Bỏ chọn 1 tin → mở khóa lại tin thứ 6 ngay lập tức
    btn1.click();
    expect(btn1.getAttribute('aria-checked')).toBe('false');
    expect(btn11.hasAttribute('data-limited')).toBe(false);
    vi.restoreAllMocks();
  });

  it('đổi sang cuộc trò chuyện khác trong cùng container (như Zalo) thì xóa sạch tin cũ, báo đổi chat và quét lại tin mới', async () => {
    let activeChat = 'hdr:Nhóm A|ava-a';
    const onConversationChange = vi.fn();
    const adapter: PlatformAdapter = {
      ...createFakeAdapter(container),
      getConversationKey: () => activeChat,
    };
    container.appendChild(makeMsg(1));
    container.appendChild(makeMsg(2));
    const handle = startObserver(adapter, createMockCtx(), {
      isActive: () => true,
      onConversationChange,
    });
    await vi.advanceTimersByTimeAsync(350);
    expect(handle.collected().map((m) => m.id)).toEqual(['msg-1', 'msg-2']);
    const conv1 = handle.conversationId();

    // Đổi sang người B trong cùng container DOM (URL không đổi, container không đổi)
    activeChat = 'hdr:Người B|ava-b';
    container.replaceChildren(makeMsg(101), makeMsg(102));
    await vi.advanceTimersByTimeAsync(350);

    expect(onConversationChange).toHaveBeenCalledTimes(1);
    expect(handle.conversationId()).not.toBe(conv1);
    expect(handle.collected().map((m) => m.id)).toEqual(['msg-101', 'msg-102']);
  });

  it('bỏ qua tin của chính mình', () => {
    container.appendChild(makeMsg(1));
    container.appendChild(makeMsg(2, true));
    container.appendChild(makeMsg(3));
    start();
    vi.advanceTimersByTime(350);
    expect(scanned).toEqual(['msg-3', 'msg-1']);
  });

  it('quét lại khi ảnh trong tin vừa tải xong (nội dung thật sự đổi)', async () => {
    const msg = makeMsg(1);
    const img = document.createElement('img');
    img.src = 'https://example.com/placeholder.png';
    msg.appendChild(img);
    container.appendChild(msg);
    start();
    vi.advanceTimersByTime(350);
    img.src = 'https://example.com/real-photo.jpg';
    await vi.advanceTimersByTimeAsync(350);
    expect(scanned).toEqual(['msg-1', 'msg-1']);
  });
});

describe('vị trí vòng tròn tick', () => {
  it('nằm ở góc dưới bên phải ảnh khi phần tử tin nhắn chính là thẻ <img>', async () => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
    const container = document.createElement('div');
    const row = document.createElement('div');
    const img = document.createElement('img');
    img.className = 'msg';
    img.dataset.id = 'photo';
    img.dataset.text = 'ảnh';
    row.appendChild(img);
    container.appendChild(row);
    document.body.appendChild(container);
    const box = (left: number, width: number, top: number, height: number) =>
      () => ({ left, width, right: left + width, top, height, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
    container.getBoundingClientRect = box(0, 1000, 0, 800);
    row.getBoundingClientRect = box(0, 1000, 0, 400);
    img.getBoundingClientRect = box(100, 700, 0, 400);

    const handle = startObserver(createFakeAdapter(container), createMockCtx(), { isActive: () => true });
    await vi.advanceTimersByTimeAsync(350);
    handle.setMode('custom');
    const mark = row.querySelector<HTMLElement>('[data-scamshield-mark]');
    // Huy hiệu nằm gọn trong chiều cao hàng tin (chừa 3px cho viền trắng + bóng) để hàng dưới không cắt mất đáy nút
    expect(mark?.style.left).toBe('790px'); // 800 + 10 - 20
    expect(mark?.style.top).toBe('377px'); // 400 - 20 - 3 (377 + 20 + 3 = 400 <= chiều cao hàng)
    vi.useRealTimers();
    document.body.innerHTML = '';
  });
});
