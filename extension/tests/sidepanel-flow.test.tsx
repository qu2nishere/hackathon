import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import { messengerAdapter } from '@/content/adapters/messenger';
import { MessageCheckPage } from '@/components/MessageCheckPage';
import SidePanelApp from '@/entrypoints/sidepanel/App';
import { DEFAULT_SETTINGS } from '@/lib/settings';
import { bumpStats } from '@/lib/stats';
import type { AnalyzeRequest } from '@/lib/types';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

async function flushUi(ms = 40) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}

describe('SidePanel UI end-to-end flow (DOM -> SidePanel -> Server -> UI)', () => {
  let host: HTMLDivElement;
  let chatHost: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    fakeBrowser.reset();
    await fakeBrowser.storage.local.set({ settings: { ...DEFAULT_SETTINGS } });

    host = document.createElement('div');
    chatHost = document.createElement('div');
    chatHost.innerHTML = `
      <div role="main">
        <div role="grid" aria-label="Messages in conversation">
          <div role="row">
            <div dir="auto">Vietcombank thông báo: tài khoản bị khoá trong 24h, gửi mã OTP gấp tại <a href="https://vietcornbank-xacminh.top">vietcornbank-xacminh.top</a></div>
          </div>
        </div>
      </div>`;
    document.body.append(chatHost, host);
    root = createRoot(host);

    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation(async (rawMsg) => {
      const msg = rawMsg as { type?: string; action?: { type?: string }; payload?: AnalyzeRequest };
      if (msg?.type === 'TAB_ACTION' && msg.action?.type === 'GET_LATEST_MESSAGE') {
        const container = messengerAdapter.getMessageContainer()!;
        const [row] = messengerAdapter.findMessageElements(container);
        const parsed = messengerAdapter.parse(row!)!;
        return {
          ok: true,
          platform: parsed.platform,
          hasMessage: true,
          text: parsed.text,
          links: parsed.links,
          images: [],
        };
      }
      if (msg?.type === 'HEALTH') {
        return {
          ok: true,
          health: { status: 'ok', model_loaded: false, model_version: 'rules-only', ocr_loaded: false, uptime_s: 1 },
        };
      }
      if (msg?.type === 'FEEDBACK') {
        return { ok: true };
      }
      if (msg?.type === 'ANALYZE' && msg.payload) {
        await bumpStats(true);
        return {
          ok: true,
          cached: false,
          contentHash: 'hash-1',
          result: {
            request_id: 'test-1',
            risk_level: 'dangerous',
            risk_score: 0.955,
            category: 'phishing_account',
            reasons: [
              { code: 'URL_BLACKLISTED', message: "Tên miền 'vietcornbank-xacminh.top' nằm trong danh sách lừa đảo đã biết", weight: 0.85 },
              { code: 'RULE_OTP_REQUEST', message: 'Yêu cầu cung cấp mã OTP hoặc mật khẩu', weight: 0.35 },
            ],
            advice: 'Không đăng nhập qua link lạ, không đọc mã OTP cho bất kỳ ai.',
            text_analysis: null,
            url_analysis: [],
            image_analysis: [],
            model_version: 'rules-only',
            processing_ms: 5,
          },
        };
      }
      return { ok: false };
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    chatHost.remove();
    vi.restoreAllMocks();
  });

  it('counts Unicode characters consistently in the preview and manual input', async () => {
    vi.mocked(fakeBrowser.runtime.sendMessage).mockResolvedValueOnce({
      ok: true, platform: 'messenger', hasMessage: true, textTruncated: true,
      text: '🙂'.repeat(500), links: [], images: [],
    });
    await act(async () => {
      root.render(<MessageCheckPage
        settings={{ ...DEFAULT_SETTINGS, enabled: true, consentGiven: true }}
        onRequireConsent={vi.fn()} onChecked={vi.fn()}
      />);
    });
    const input = host.querySelector<HTMLTextAreaElement>('#preview-text')!;
    // the counter sits at the bottom-right of the box and counts characters, not UTF-16 units
    expect(host.querySelector('[data-testid="text-counter"]')?.textContent).toBe('500/500');
    expect(host.textContent).toContain('500 ký tự cuối');
    const value = 'a'.repeat(499) + '🙂';
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, value + 'b');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(input.value).toBe(value);
    expect(host.querySelector('[data-testid="text-counter"]')?.textContent).toBe('500/500');
    expect(host.textContent).not.toContain('500 ký tự cuối');
    expect(host.textContent).toContain('Nội dung vượt quá 500 ký tự'); // the paste went over: warn right away
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, 'xin chào');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(host.querySelector('[data-testid="text-counter"]')?.textContent).toBe('8/500'); // always shown
    expect(host.textContent).not.toContain('Nội dung vượt quá');
  });

  it('khóa nút tê tê khi chưa đồng ý -> tick đồng ý -> bật bảo vệ -> tự nạp tin từ DOM Messenger -> gửi kiểm tra ra cảnh báo Nguy hiểm và góp ý được', async () => {
    await act(async () => {
      root.render(React.createElement(SidePanelApp));
    });
    await flushUi();

    // 1. Trạng thái ban đầu: chưa đồng ý điều khoản → khóa không cho bật
    expect(host.textContent).toContain('Cần đồng ý điều khoản để bật');
    const shieldBtn = host.querySelector<HTMLButtonElement>('button[role="switch"]')!;
    expect(shieldBtn.getAttribute('aria-disabled')).toBe('true');

    await act(async () => {
      shieldBtn.click();
    });
    await flushUi();
    expect(host.textContent).toContain('Vui lòng tick đồng ý điều khoản bên dưới để sử dụng');

    // 2. Tick đồng ý điều khoản → mở khóa và bật bảo vệ (tê tê cuộn giáp)
    const consentCb = host.querySelector<HTMLInputElement>('#consent-checkbox')!;
    await act(async () => {
      consentCb.click();
    });
    await flushUi();
    expect(host.textContent).toContain('Đang tắt bảo vệ');

    await act(async () => {
      shieldBtn.click();
    });
    await flushUi();
    expect(host.textContent).toContain('Đang bật bảo vệ');
    expect(host.querySelector('img[alt="Tê tê đang cuộn giáp bảo vệ"]')).not.toBeNull();

    // 3. Chuyển sang Trang 2 ("Kiểm tra tin") → tự động nạp tin nhắn + link từ DOM Messenger
    const checkTabBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Kiểm tra tin')!;
    await act(async () => {
      checkTabBtn.click();
    });
    await flushUi();

    expect(host.textContent).toContain('Đang đọc từ Messenger');
    const textarea = host.querySelector<HTMLTextAreaElement>('#preview-text')!;
    expect(textarea.value).toContain('Vietcombank thông báo');
    expect(host.textContent).toContain('vietcornbank-xacminh.top');

    // 4. Bấm "Kiểm tra tin nhắn này" → nhận kết quả và hiển thị cảnh báo Nguy hiểm dễ hiểu + lời khuyên
    const sendBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Kiểm tra tin nhắn này'))!;
    await act(async () => {
      sendBtn.click();
    });
    await flushUi();

    expect(host.textContent).toContain('Nguy hiểm — có thể là lừa đảo');
    expect(host.textContent).toContain('Mức rủi ro: Cao');
    expect(host.textContent).toContain('Đánh cắp tài khoản / OTP');
    expect(host.textContent).toContain('Yêu cầu cung cấp mã OTP hoặc mật khẩu');
    expect(host.textContent).toContain('Bạn nên làm gì ngay?');

    // 4b. Góp ý kết quả sai hoạt động bình thường
    const feedbackBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Báo tin an toàn'))!;
    await act(async () => {
      feedbackBtn.click();
    });
    await flushUi();
    expect(host.textContent).toContain('Cảm ơn bạn đã góp ý');

    // 5. Tin mới trong cùng nền tảng (Messenger) được nạp tự động theo thời gian thực, vẫn ở trang Kiểm tra
    await act(async () => {
      vi.mocked(fakeBrowser.runtime.sendMessage).mockResolvedValueOnce({
        ok: true, platform: 'messenger', hasMessage: true,
        text: 'Chiều nay 5h đi ăn lẩu không?', links: [], images: [],
      });
      await fakeBrowser.runtime.onMessage.trigger(
        { type: 'LATEST_MESSAGE_UPDATED', platform: 'messenger' },
        { id: fakeBrowser.runtime.id, tab: { active: true } } as never,
      );
    });
    await flushUi();
    expect(host.textContent).toContain('Đang đọc từ Messenger');
    expect(host.querySelector<HTMLTextAreaElement>('#preview-text')!.value).toBe('Chiều nay 5h đi ăn lẩu không?');

    // 6. Chuyển sang tab của nền tảng khác (Discord) → quay về trang "Bảo vệ", không nạp tin của Discord
    await act(async () => {
      vi.mocked(fakeBrowser.runtime.sendMessage).mockResolvedValueOnce({
        ok: true, platform: 'discord', hasMessage: true, text: 'tin của Discord', links: [], images: [],
      });
      await fakeBrowser.tabs.onActivated.trigger({ tabId: 2, windowId: 1 });
    });
    await flushUi();
    expect(host.querySelector('#preview-text')).toBeNull();
    expect(host.textContent).not.toContain('tin của Discord');
    expect(host.textContent).toContain('Đang bật bảo vệ');
    expect(host.textContent).toContain('1Đã kiểm tra');
    expect(host.textContent).toContain('1Đã cảnh báo');
  });

  it('chuyển sang người trò chuyện khác trong cùng 1 nền tảng → tự quay về tab Bảo vệ', async () => {
    await fakeBrowser.storage.local.set({ settings: { ...DEFAULT_SETTINGS, consentGiven: true, enabled: true } });
    vi.mocked(fakeBrowser.runtime.sendMessage).mockImplementation(async (rawMsg) => {
      const msg = rawMsg as { type?: string; action?: { type?: string } };
      if (msg?.type === 'HEALTH') {
        return { ok: true, health: { status: 'ok', model_loaded: false, model_version: 'rules-only', ocr_loaded: false, uptime_s: 1 } };
      }
      if (msg?.type === 'TAB_ACTION' && msg.action?.type === 'GET_LATEST_MESSAGE') {
        return {
          ok: true, platform: 'zalo', conversationId: 'tab1:1', hasMessage: true,
          text: 'Tin của người A', links: [], images: [], count: 1,
        };
      }
      return { ok: false };
    });

    await act(async () => {
      root.render(React.createElement(SidePanelApp));
    });
    await flushUi();

    const checkTabBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Kiểm tra tin')!;
    await act(async () => {
      checkTabBtn.click();
    });
    await flushUi();
    expect(host.querySelector<HTMLTextAreaElement>('#preview-text')!.value).toBe('Tin của người A');

    // Đổi người trò chuyện trên cùng tab Zalo → nhận CONVERSATION_CHANGED → quay về trang Bảo vệ
    await act(async () => {
      await fakeBrowser.runtime.onMessage.trigger(
        { type: 'CONVERSATION_CHANGED', platform: 'zalo', conversationId: 'tab1:2' },
        { id: fakeBrowser.runtime.id, tab: { active: true } } as never,
      );
    });
    await flushUi();
    expect(host.querySelector('#preview-text')).toBeNull();
    expect(host.textContent).toContain('Đang bật bảo vệ');

    // Mở lại "Kiểm tra tin" (người B), rồi đổi sang người C qua conversationId mới khi tab cập nhật
    vi.mocked(fakeBrowser.runtime.sendMessage).mockImplementation(async (rawMsg) => {
      const msg = rawMsg as { type?: string; action?: { type?: string } };
      if (msg?.type === 'TAB_ACTION' && msg.action?.type === 'GET_LATEST_MESSAGE') {
        return {
          ok: true, platform: 'zalo', conversationId: 'tab1:2', hasMessage: true,
          text: 'Tin của người B', links: [], images: [], count: 1,
        };
      }
      return { ok: false };
    });
    const checkTabBtn2 = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Kiểm tra tin')!;
    await act(async () => {
      checkTabBtn2.click();
    });
    await flushUi();
    expect(host.querySelector<HTMLTextAreaElement>('#preview-text')!.value).toBe('Tin của người B');

    await act(async () => {
      vi.mocked(fakeBrowser.runtime.sendMessage).mockResolvedValueOnce({
        ok: true, platform: 'zalo', conversationId: 'tab1:3', hasMessage: true,
        text: 'Tin của người C', links: [], images: [], count: 1,
      });
      await fakeBrowser.runtime.onMessage.trigger(
        { type: 'LATEST_MESSAGE_UPDATED', platform: 'zalo', conversationId: 'tab1:3' },
        { id: fakeBrowser.runtime.id, tab: { active: true } } as never,
      );
    });
    await flushUi();
    expect(host.querySelector('#preview-text')).toBeNull();
    expect(host.textContent).not.toContain('Tin của người C');
    expect(host.textContent).toContain('Đang bật bảo vệ');
  });

  it('chuyển đổi giữa 2 nút Tùy chọn và Tin nhắn gần nhất gửi đúng SET_SELECTION_MODE xuống trang chat', async () => {
    const actions: Array<{ type?: string; mode?: string }> = [];
    vi.mocked(fakeBrowser.runtime.sendMessage).mockImplementation(async (rawMsg) => {
      const msg = rawMsg as { type?: string; action?: { type?: string; mode?: string } };
      if (msg?.type === 'TAB_ACTION' && msg.action) {
        actions.push(msg.action);
        if (msg.action.type === 'SET_SELECTION_MODE' && msg.action.mode === 'custom') {
          return {
            ok: true, platform: 'zalo', selectionMode: 'custom', conversationId: 'z:1',
            hasMessage: false, text: '', links: [], images: [], count: 0, total: 5,
          };
        }
        return {
          ok: true, platform: 'zalo', selectionMode: 'latest', conversationId: 'z:1',
          hasMessage: true, text: '10 tin gần nhất', links: [], images: [], count: 10, total: 10,
        };
      }
      return { ok: false };
    });

    await act(async () => {
      root.render(<MessageCheckPage
        settings={{ ...DEFAULT_SETTINGS, enabled: true, consentGiven: true }}
        onRequireConsent={vi.fn()} onChecked={vi.fn()}
      />);
    });
    await flushUi();

    const customBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Tùy chọn')!;
    const latestBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Tin nhắn gần nhất')!;
    expect(latestBtn.getAttribute('aria-pressed')).toBe('true');
    expect(customBtn.getAttribute('aria-pressed')).toBe('false');

    await act(async () => {
      customBtn.click();
    });
    await flushUi();
    expect(customBtn.getAttribute('aria-pressed')).toBe('true');
    expect(actions).toContainEqual({ type: 'SET_SELECTION_MODE', mode: 'custom' });
    expect(host.querySelector<HTMLTextAreaElement>('#preview-text')!.value).toBe('');

    await act(async () => {
      latestBtn.click();
      // Mô phỏng sự kiện LATEST_MESSAGE_UPDATED bắn về trong lúc SET_SELECTION_MODE đang chờ ảnh nén
      await fakeBrowser.runtime.onMessage.trigger(
        { type: 'LATEST_MESSAGE_UPDATED', platform: 'zalo', conversationId: 'z:1' },
        { id: fakeBrowser.runtime.id, tab: { active: true } } as never,
      );
    });
    await flushUi();
    expect(latestBtn.getAttribute('aria-pressed')).toBe('true');
    expect(latestBtn.disabled).toBe(false);
    expect(customBtn.disabled).toBe(false);
    expect(actions).toContainEqual({ type: 'SET_SELECTION_MODE', mode: 'latest' });
    expect(host.querySelector<HTMLTextAreaElement>('#preview-text')!.value).toBe('10 tin gần nhất');
  });
});
