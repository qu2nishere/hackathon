import { CATEGORY_LABEL } from '@/lib/constants';
import type { ExtMessage } from '@/lib/messages';
import type { Settings } from '@/lib/settings';
import type { NormalizedMessage, Reason, ViewLevel } from '@/lib/types';
import { BADGE_CSS } from './badge.css';

export interface BadgeView {
  level: ViewLevel;
  score?: number;
  category?: string;
  reasons?: Reason[];
  advice?: string;
  requestId?: string;
  contentHash?: string;
  flaggedUrls?: string[];
}

export interface BadgeHandle {
  update(v: BadgeView): void;
  remove(): void;
}

const LEVEL: Record<ViewLevel, { icon: string; label: string }> = {
  safe: { icon: '✓', label: 'An toàn' },
  suspicious: { icon: '⚠', label: 'Đáng ngờ' },
  dangerous: { icon: '⛔', label: 'Nguy hiểm — có thể là lừa đảo' },
  unknown: { icon: '?', label: 'Chưa kiểm tra được' },
  loading: { icon: '⏳', label: 'Đang kiểm tra…' },
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, cls?: string) {
  const n = document.createElement(tag);
  if (text) n.textContent = text; // KHÔNG dùng innerHTML với dữ liệu từ server
  if (cls) n.className = cls;
  return n;
}

export function renderBadge(anchor: HTMLElement, initial: BadgeView, msg: NormalizedMessage, getSettings: () => Settings): BadgeHandle {
  anchor.querySelector(':scope > .scamshield-host')?.remove();
  const host = el('span', undefined, 'scamshield-host');
  host.style.cssText = 'display:inline-block;position:relative;vertical-align:middle;margin-left:6px;';
  const root = host.attachShadow({ mode: 'open' });
  const style = el('style', BADGE_CSS);
  const button = el('button', undefined, 'badge');
  button.type = 'button';
  const pop = el('div', undefined, 'pop');
  pop.hidden = true;
  root.append(style, button, pop);
  anchor.appendChild(host);

  let view = initial;

  const renderPop = () => {
    pop.replaceChildren();
    const meta = LEVEL[view.level];
    pop.append(el('h4', `${meta.icon} ${meta.label}${view.score != null ? ` (${Math.round(view.score * 100)}%)` : ''}`));
    if (view.category && view.category !== 'none') pop.append(el('div', `Loại: ${CATEGORY_LABEL[view.category] ?? view.category}`));
    if (view.reasons?.length) {
      const ul = el('ul');
      view.reasons.slice(0, 4).forEach((r) => ul.append(el('li', r.message)));
      pop.append(ul);
    }
    if (view.advice) pop.append(el('div', view.advice, 'advice'));
    const actions = el('div', undefined, 'actions');
    const report = el('button', 'Báo sai');
    report.addEventListener('click', () => {
      const s = getSettings();
      const payload: ExtMessage = {
        type: 'FEEDBACK',
        payload: {
          request_id: view.requestId ?? null,
          user_label: view.level === 'dangerous' || view.level === 'suspicious' ? 'not_scam' : 'scam',
          predicted_level: view.level === 'safe' || view.level === 'suspicious' || view.level === 'dangerous' ? view.level : null,
          content_hash: view.contentHash ?? '',
          text: s.feedbackIncludeText ? msg.text : null,
          platform: msg.platform,
        },
      };
      void browser.runtime.sendMessage(payload);
      report.textContent = 'Đã gửi, cảm ơn bạn!';
      report.disabled = true;
    });
    const hide = el('button', 'Ẩn cảnh báo');
    hide.addEventListener('click', () => host.remove());
    actions.append(report, hide);
    pop.append(actions);
  };

  const render = () => {
    const meta = LEVEL[view.level];
    button.className = `badge ${view.level}`;
    button.replaceChildren(el('span', meta.icon, 'icon'), el('span', meta.label));
    button.setAttribute('aria-label', `ScamShield: ${meta.label}`);
    if (!pop.hidden) renderPop();
  };

  button.addEventListener('click', (e) => {
    e.stopPropagation();
    if (view.level === 'loading') return;
    pop.hidden = !pop.hidden;
    if (!pop.hidden) renderPop();
  });

  render();
  return {
    update(v) { view = v; render(); },
    remove() { host.remove(); },
  };
}
