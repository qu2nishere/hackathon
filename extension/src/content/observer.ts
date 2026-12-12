import type { ContentScriptContext } from 'wxt/utils/content-script-context'; // VERIFY: đường import theo phiên bản WXT
import { CONTAINER_MAX_RETRIES, CONTAINER_RETRY_MS, DEBOUNCE_MS, INITIAL_SCAN_LIMIT } from '@/lib/constants';
import type { NormalizedMessage } from '@/lib/types';
import type { PlatformAdapter } from './adapters/types';

interface ObserverHooks {
  isActive(): boolean;
  includeOwn(): boolean;
  onMessages(msgs: NormalizedMessage[]): void;
  onPreview?(latest: NormalizedMessage): void;
}

export function startObserver(adapter: PlatformAdapter, ctx: ContentScriptContext, hooks: ObserverHooks): void {
  let observer: MutationObserver | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retryId: number | undefined;
  const pending = new Set<HTMLElement>();
  const previewPending = new Set<HTMLElement>();

  const flush = () => {
    const els = [...pending];
    pending.clear();
    const previewEls = [...previewPending];
    previewPending.clear();

    if (hooks.isActive()) {
      const msgs: NormalizedMessage[] = [];
      for (const el of els) {
        if (el.dataset.scamshieldChecked) continue;
        el.dataset.scamshieldChecked = '1';
        const m = adapter.parse(el);
        if (m && (m.isIncoming || hooks.includeOwn())) msgs.push(m);
      }
      if (msgs.length) hooks.onMessages(msgs);
    }

    if (hooks.onPreview && previewEls.length) {
      let fallbackLatest: NormalizedMessage | null = null;
      for (let i = previewEls.length - 1; i >= 0; i--) {
        const m = adapter.parse(previewEls[i]!);
        if (!m) continue;
        if (!fallbackLatest) fallbackLatest = m;
        if (m.isIncoming || hooks.includeOwn()) {
          hooks.onPreview(m);
          fallbackLatest = null;
          break;
        }
      }
      if (fallbackLatest) hooks.onPreview(fallbackLatest);
    }
  };

  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(flush, DEBOUNCE_MS);
  };

  const queueForPreview = (c: HTMLElement, added: Node[]) => {
    let found = false;
    for (const n of added) {
      adapter.findMessageElements(n).forEach((el) => {
        pending.add(el);
        previewPending.add(el);
        found = true;
      });
    }
    // Ảnh/đính kèm thường được nạp trễ bên trong bong bóng tin nhắn có sẵn → lấy tin cuối trong container
    if (!found) {
      const last = adapter.findMessageElements(c).at(-1);
      if (last) previewPending.add(last);
    }
  };

  const attach = () => {
    observer?.disconnect();
    if (retryId) clearInterval(retryId);
    let tries = 0;
    const tryAttach = (): boolean => {
      const c = adapter.getMessageContainer();
      if (!c) {
        if (++tries >= CONTAINER_MAX_RETRIES && retryId) clearInterval(retryId);
        return false;
      }
      if (retryId) clearInterval(retryId);
      adapter.findMessageElements(c).slice(-INITIAL_SCAN_LIMIT).forEach((el) => {
        pending.add(el);
        previewPending.add(el);
      });
      schedule();
      observer = new MutationObserver((mutations) => {
        for (const m of mutations) {
          if (m.type === 'childList' && m.addedNodes.length) {
            queueForPreview(c, [...m.addedNodes]);
          } else if (m.type === 'attributes' && m.target instanceof HTMLImageElement) {
            // Ảnh E2EE thường được giải mã bất đồng bộ rồi mới gán src="blob:..."
            const msgEl = adapter.findMessageElements(c).find((el) => el.contains(m.target)) ??
              adapter.findMessageElements(c).at(-1);
            if (msgEl) {
              delete msgEl.dataset.scamshieldChecked;
              pending.add(msgEl);
              previewPending.add(msgEl);
            }
          }
        }
        if (pending.size || previewPending.size) schedule();
      });
      observer.observe(c, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
      return true;
    };
    if (!tryAttach()) {
      retryId = ctx.setInterval(() => {
        tryAttach();
      }, CONTAINER_RETRY_MS);
    }
  };

  attach();
  ctx.addEventListener(window, 'wxt:locationchange', attach); // SPA đổi cuộc trò chuyện
  ctx.onInvalidated(() => observer?.disconnect());
}
