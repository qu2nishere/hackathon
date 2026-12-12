import type { ContentScriptContext } from 'wxt/utils/content-script-context'; // VERIFY: đường import theo phiên bản WXT
import { CONTAINER_MAX_RETRIES, CONTAINER_RETRY_MS, DEBOUNCE_MS, INITIAL_SCAN_LIMIT } from '@/lib/constants';
import type { NormalizedMessage } from '@/lib/types';
import type { PlatformAdapter } from './adapters/types';

interface ObserverHooks {
  isActive(): boolean;
  includeOwn(): boolean;
  onMessages(msgs: NormalizedMessage[]): void;
}

export function startObserver(adapter: PlatformAdapter, ctx: ContentScriptContext, hooks: ObserverHooks): void {
  let observer: MutationObserver | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retryId: number | undefined;
  const pending = new Set<HTMLElement>();

  const flush = () => {
    const els = [...pending];
    pending.clear();
    if (!hooks.isActive()) return;
    const msgs: NormalizedMessage[] = [];
    for (const el of els) {
      if (el.dataset.scamshieldChecked) continue;
      el.dataset.scamshieldChecked = '1';
      const m = adapter.parse(el);
      if (m && (m.isIncoming || hooks.includeOwn())) msgs.push(m);
    }
    if (msgs.length) hooks.onMessages(msgs);
  };

  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(flush, DEBOUNCE_MS);
  };

  const attach = () => {
    observer?.disconnect();
    if (retryId) clearInterval(retryId);
    let tries = 0;
    retryId = ctx.setInterval(() => {
      const c = adapter.getMessageContainer();
      if (!c) {
        if (++tries >= CONTAINER_MAX_RETRIES) clearInterval(retryId);
        return;
      }
      clearInterval(retryId);
      adapter.findMessageElements(c).slice(-INITIAL_SCAN_LIMIT).forEach((el) => pending.add(el));
      schedule();
      observer = new MutationObserver((mutations) => {
        for (const m of mutations) m.addedNodes.forEach((n) => adapter.findMessageElements(n).forEach((el) => pending.add(el)));
        if (pending.size) schedule();
      });
      observer.observe(c, { childList: true, subtree: true });
    }, CONTAINER_RETRY_MS);
  };

  attach();
  ctx.addEventListener(window, 'wxt:locationchange', attach); // SPA đổi cuộc trò chuyện
  ctx.onInvalidated(() => observer?.disconnect());
}
