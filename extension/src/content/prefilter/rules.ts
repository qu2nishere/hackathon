import { PREFILTER_THRESHOLD } from '@/lib/constants';
import { normalizeForMatch } from '@/lib/text';
import KEYWORDS from './keywords.vi.json';

export interface PrefilterResult {
  score: number;
  hits: string[];
  shouldSend: boolean;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
const toRegex = (kw: string) => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(normalizeForMatch(kw))}(?=$|[^\\p{L}\\p{N}])`, 'u');

const GROUPS = Object.entries(KEYWORDS.groups).map(([name, g]) => ({
  name,
  weight: g.weight,
  patterns: g.keywords.map(toRegex),
}));

const MONEY_RE = /\d+([.,]\d+)*\s?(k|tr|trieu|cu|d|dong|vnd|usd)(?=$|[^\p{L}])/u;

export function prefilter(text: string, hasLinks: boolean, hasImages: boolean): PrefilterResult {
  const t = normalizeForMatch(text);
  const hits: string[] = [];
  let score = 0;
  for (const g of GROUPS) {
    if (g.patterns.some((p) => p.test(t))) {
      score += g.weight;
      hits.push(g.name);
    }
  }
  if (!hits.includes('money') && MONEY_RE.test(t)) {
    score += 0.2;
    hits.push('money');
  }
  if (hasLinks) { score += 0.3; hits.push('link'); }
  if (hasImages) { score += 0.3; hits.push('image'); }
  score = Math.min(1, Math.round(score * 100) / 100);
  return { score, hits, shouldSend: score >= PREFILTER_THRESHOLD || hasLinks || hasImages };
}
