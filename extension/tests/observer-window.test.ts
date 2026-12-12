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
  it('bắt đầu từ tin thứ 50 tính từ mới nhất', () => {
    expect(pickStartIndex(65, 50)).toBe(15);
    expect(pickStartIndex(12, 50)).toBe(0);
  });
});

describe('startObserver với vạch bắt đầu cố định', () => {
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

  it('quét đúng 50 tin mới nhất, mới nhất trước, và gắn vạch xanh', () => {
    for (let i = 1; i <= 70; i++) container.appendChild(makeMsg(i));
    start();
    vi.advanceTimersByTime(350);
    expect(scanned).toHaveLength(50);
    expect(scanned[0]).toBe('msg-70');
    expect(scanned.at(-1)).toBe('msg-21');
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
    expect(scanned).toHaveLength(50);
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
    expect(handle.collected().map((m) => m.id)).toEqual(Array.from({ length: 50 }, (_, i) => `msg-${i + 11}`));

    // Cuộn lên: ứng dụng gỡ 30 tin cuối khỏi DOM và nạp tin cũ phía trên
    [...container.querySelectorAll('.msg')].slice(-30).forEach((el) => el.remove());
    for (let i = 0; i > -10; i--) container.prepend(makeMsg(i));
    await vi.advanceTimersByTimeAsync(350);
    expect(handle.collected()).toHaveLength(50);
    expect(handle.collected()[0]!.id).toBe('msg-11');

    // Cuộn xuống lại: tin được vẽ lại (phần tử mới, cùng nội dung) không bị thu trùng, tin mới nối cuối
    for (let i = 31; i <= 61; i++) container.appendChild(makeMsg(i));
    await vi.advanceTimersByTimeAsync(350);
    const ids = handle.collected().map((m) => m.id);
    expect(ids).toHaveLength(51);
    expect(ids[0]).toBe('msg-11');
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
    expect(handle.collected()[0]!.id).toBe('msg-11');

    handle.moveStartTo(6 * 20 + 5); // thả vào giữa tin 6
    let ids = handle.collected().map((m) => m.id);
    expect(ids[0]).toBe('msg-6');
    expect(ids).toHaveLength(55);
    expect(ids.slice(0, 6)).toEqual(['msg-6', 'msg-7', 'msg-8', 'msg-9', 'msg-10', 'msg-11']);

    handle.moveStartTo(20 * 20 + 5);
    ids = handle.collected().map((m) => m.id);
    expect(ids[0]).toBe('msg-20');
    expect(ids).toHaveLength(41);
    expect(ids.at(-1)).toBe('msg-60');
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

  it('mỗi tin của người kia có vòng tròn tick; bỏ tick thì tin không được đưa vào Side Panel', async () => {
    container.appendChild(makeMsg(1));
    container.appendChild(makeMsg(2, true));
    container.appendChild(makeMsg(3));
    const handle = start();
    vi.advanceTimersByTime(350);
    const marks = container.querySelectorAll('[data-scamshield-mark]');
    expect(marks).toHaveLength(2); // không có vòng tròn cho tin của mình
    expect(container.querySelector('[data-id="msg-2"] [data-scamshield-mark]')).toBeNull();

    handle.toggle('msg-1');
    expect(handle.collected().map((m) => m.id)).toEqual(['msg-3']);
    await vi.advanceTimersByTimeAsync(350);
    expect(container.querySelectorAll('[data-scamshield-mark]')).toHaveLength(2); // vẫn hiện để tick lại

    handle.toggle('msg-1');
    expect(handle.collected().map((m) => m.id)).toEqual(['msg-1', 'msg-3']);

    // Bấm ✕ trên Side Panel → bỏ tick tin nguồn; gọi lại không đảo ngược trạng thái
    handle.setIncluded('msg-3', false);
    handle.setIncluded('msg-3', false);
    expect(handle.collected().map((m) => m.id)).toEqual(['msg-1']);
    await vi.advanceTimersByTimeAsync(350);
    const mark3 = container.querySelector('[data-id="msg-3"] [data-scamshield-mark]');
    expect(mark3).not.toBeNull();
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

    startObserver(createFakeAdapter(container), createMockCtx(), { isActive: () => true });
    await vi.advanceTimersByTimeAsync(350);
    const mark = row.querySelector<HTMLElement>('[data-scamshield-mark]');
    // Huy hiệu chồng lên góc dưới bên phải ảnh: lòi ra 8px bên phải, 4px bên dưới (kích thước 22px)
    expect(mark?.style.left).toBe('786px'); // 800 + 8 - 22
    expect(mark?.style.top).toBe('382px'); // 400 + 4 - 22
    vi.useRealTimers();
    document.body.innerHTML = '';
  });
});
