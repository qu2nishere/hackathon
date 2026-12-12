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

/** Biểu tượng tê tê xanh mini vẽ bằng DOM API thuần (không dùng innerHTML). */
function createMiniPangolin(): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', '22');
  svg.setAttribute('height', '22');
  svg.setAttribute('viewBox', '0 0 32 32');
  svg.setAttribute('aria-hidden', 'true');
  const add = (tag: string, attrs: Record<string, string>) => {
    const node = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
    svg.appendChild(node);
  };
  add('circle', { cx: '16', cy: '16', r: '14', fill: '#dcfce7', stroke: '#143321', 'stroke-width': '2' });
  add('path', {
    d: 'M8 20C8 12 13 8 20 9C25 10 27 15 26 21C25 24 22 25 18 25H11C9 25 8 23 8 20Z',
    fill: '#22a055',
    stroke: '#143321',
    'stroke-width': '2',
  });
  add('path', {
    d: 'M6 19C6 15 9 13 13 14C16 15 17 18 16 20C15 22 10 22 6 20Z',
    fill: '#a7f3b5',
    stroke: '#143321',
    'stroke-width': '1.8',
  });
  add('circle', { cx: '11.5', cy: '17', r: '1.5', fill: '#143321' });
  return svg;
}

export function renderBadge(
  anchor: HTMLElement,
  initial: BadgeView,
  msg: NormalizedMessage,
  getSettings: () => Settings,
): BadgeHandle {
  anchor.querySelector(':scope > .scamshield-host')?.remove();
  const host = el('span', undefined, 'scamshield-host');
  host.style.cssText = 'display:inline-block;position:relative;vertical-align:middle;margin-left:6px;';
  const root = host.attachShadow({ mode: 'closed' });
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

    const head = el('div', undefined, `pop-head ${view.level}`);
    head.append(
      createMiniPangolin(),
      el('h4', `${meta.icon} ${meta.label}${view.score != null ? ` (${Math.round(view.score * 100)}%)` : ''}`),
    );
    pop.append(head);

    const body = el('div', undefined, 'pop-body');
    if (view.category && view.category !== 'none') {
      body.append(el('div', `Loại: ${CATEGORY_LABEL[view.category] ?? view.category}`, 'cat'));
    }
    if (view.reasons?.length) {
      const ul = el('ul');
      view.reasons.slice(0, 4).forEach((r) => ul.append(el('li', r.message)));
      body.append(ul);
    }
    if (view.flaggedUrls?.length) {
      const domains = new Set(view.flaggedUrls.flatMap(url => {
        try { return [new URL(url).hostname]; } catch { return []; }
      }));
      if (domains.size) body.append(el('div', 'Tên miền bị cảnh báo: ' + [...domains].join(', ')));
    }
    if (view.advice) body.append(el('div', view.advice, 'advice'));

    const actions = el('div', undefined, 'actions');
    const report = el('button', 'Báo sai', 'primary');
    report.type = 'button';
    report.addEventListener('click', async () => {
      const s = getSettings();
      const payload: ExtMessage = {
        type: 'FEEDBACK',
        payload: {
          request_id: view.requestId ?? null,
          user_label: view.level === 'dangerous' || view.level === 'suspicious' ? 'not_scam' : 'scam',
          predicted_level:
            view.level === 'safe' || view.level === 'suspicious' || view.level === 'dangerous' ? view.level : null,
          content_hash: view.contentHash ?? '',
          text: s.feedbackIncludeText ? msg.text : null,
          platform: msg.platform,
        },
      };
      report.disabled = true;
      const reply = await browser.runtime.sendMessage(payload).catch(() => null);
      report.textContent = reply?.ok ? 'Đã gửi, cảm ơn bạn!' : 'Thử gửi lại';
      report.disabled = !!reply?.ok;
    });
    const hide = el('button', 'Ẩn cảnh báo');
    hide.type = 'button';
    hide.addEventListener('click', () => host.remove());
    if (view.requestId && view.contentHash) actions.append(report);
    actions.append(hide);
    body.append(actions);
    pop.append(body);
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
    update(v) {
      view = v;
      render();
    },
    remove() {
      host.remove();
    },
  };
}
