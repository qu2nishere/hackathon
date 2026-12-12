import type { AnalyzeReply, ExtMessage } from '@/lib/messages';
import { buildPayload } from '@/lib/payload';
import { canScan, type Settings } from '@/lib/settings';
import type { NormalizedMessage } from '@/lib/types';
import type { PlatformAdapter } from './adapters/types';
import { encodeImages } from './extract/images';
import { renderBadge } from './ui/badge';
import { guardLinks, highlightDanger } from './ui/linkGuard';

export async function prepareMessage(m: NormalizedMessage, settings: Settings) {
  if (!canScan(settings, m.platform) || (!m.isIncoming && !settings.scanOwnMessages)) return null;
  const images = settings.analyzeImages ? await encodeImages(m.images, m.platform) : [];
  return buildPayload({ ...m, images });
}

export async function processMessage(m: NormalizedMessage, getSettings: () => Settings, adapter: PlatformAdapter) {
  const s = getSettings();
  if (!canScan(s, m.platform) || (!m.isIncoming && !s.scanOwnMessages)) return;
  if (!m.text.trim() && !m.links.length && !(s.analyzeImages && m.images.length)) return;
  const badge = renderBadge(adapter.getBadgeAnchor(m.element), { level: 'loading' }, m, getSettings);
  const isCurrent = () => s === getSettings() && m.element.isConnected;
  try {
    const payload = await prepareMessage(m, s);
    if (!isCurrent()) return badge.remove();
    if (!payload) return badge.update({ level: 'unknown' });
    const reply = await browser.runtime.sendMessage({
      type: 'ANALYZE', payload, own: !m.isIncoming,
    } satisfies ExtMessage) as AnalyzeReply | undefined;
    if (!isCurrent()) return badge.remove();
    if (!reply?.ok) return badge.update({ level: 'unknown' });

    const r = reply.result;
    const flaggedUrls = r.url_analysis.filter(u => u.risk_level !== 'safe').map(u => u.url);
    if (flaggedUrls.length) guardLinks(m.element, flaggedUrls);
    if (r.risk_level === 'safe' && !s.showSafeBadge) return badge.remove();
    badge.update({
      level: r.risk_level, score: r.risk_score, category: r.category, reasons: r.reasons,
      advice: r.advice, requestId: r.request_id, contentHash: reply.contentHash, flaggedUrls,
    });
    if (r.risk_level === 'dangerous') highlightDanger(m.element);
  } catch {
    if (isCurrent()) badge.update({ level: 'unknown' });
    else badge.remove();
  }
}
