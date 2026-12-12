import { MAX_TEXT_LENGTH, MIN_TEXT_LENGTH_ALL_MODE, CLIENT_VERSION } from '@/lib/constants';
import { sha256 } from '@/lib/hash';
import type { AnalyzeReply, ExtMessage } from '@/lib/messages';
import type { Settings } from '@/lib/settings';
import type { AnalyzeRequest, NormalizedMessage } from '@/lib/types';
import type { PlatformAdapter } from './adapters/types';
import { encodeImages } from './extract/images';
import { prefilter } from './prefilter/rules';
import { renderBadge, type BadgeView } from './ui/badge';
import { guardLinks, highlightDanger } from './ui/linkGuard';

export async function processMessage(m: NormalizedMessage, getSettings: () => Settings, adapter: PlatformAdapter) {
  const settings = getSettings();
  const anchor = adapter.getBadgeAnchor(m.element);
  const pf = prefilter(m.text, m.links.length > 0, m.images.length > 0);

  const skip =
    settings.mode === 'prefilter' ? !pf.shouldSend : m.text.length < MIN_TEXT_LENGTH_ALL_MODE && !m.links.length && !m.images.length;
  if (skip) {
    if (settings.showSafeBadge) renderBadge(anchor, { level: 'safe' }, m, getSettings);
    return;
  }

  const badge = renderBadge(anchor, { level: 'loading' }, m, getSettings);
  const images = settings.analyzeImages ? await encodeImages(m.images) : [];
  const payload: AnalyzeRequest = {
    platform: m.platform,
    text: m.text.slice(0, MAX_TEXT_LENGTH),
    links: m.links,
    images,
    lang: 'vi',
    client: { version: CLIENT_VERSION, mode: settings.mode, prefilter_score: pf.score },
  };
  const cacheKey = await sha256(`${payload.text}|${payload.links.join(',')}|${images.map((i) => i.data.length + i.data.slice(0, 64)).join(',')}`);

  const reply = (await browser.runtime.sendMessage({ type: 'ANALYZE', payload, cacheKey } satisfies ExtMessage)) as AnalyzeReply;
  if (!reply?.ok) {
    badge.update({ level: 'unknown' });
    return;
  }

  const r = reply.result;
  const view: BadgeView = {
    level: r.risk_level,
    score: r.risk_score,
    category: r.category,
    reasons: r.reasons,
    advice: r.advice,
    requestId: r.request_id,
    contentHash: cacheKey,
    flaggedUrls: r.url_analysis.filter((u) => u.risk_level !== 'safe').map((u) => u.url),
  };
  if (r.risk_level === 'safe' && !settings.showSafeBadge) {
    badge.remove();
    return;
  }
  badge.update(view);
  if (r.risk_level === 'dangerous') highlightDanger(m.element);
  if (view.flaggedUrls?.length) guardLinks(m.element, view.flaggedUrls);
}
