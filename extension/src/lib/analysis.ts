import { ApiError, postAnalyze } from './api';
import { cacheGet, cacheSet } from './cache';
import { RATE_LIMIT_PAUSE_MS, RETRY_DELAY_MS } from './constants';
import { contentHash, sha256 } from './hash';
import type { AnalyzeReply } from './messages';
import { canScan, getSettings } from './settings';
import { bumpStats } from './stats';
import type { AnalyzeRequest } from './types';

const pending = new Map<string, Promise<AnalyzeReply>>();
const waiting: Array<() => void> = [];
let slots = 3;
let pausedUntil = 0;
let storage = Promise.resolve();

// Serialize read-modify-write operations without blocking network requests.
function exclusive<T>(task: () => Promise<T>): Promise<T> {
  const next = storage.then(task);
  storage = next.then(() => undefined, () => undefined);
  return next;
}

async function dispatch(payload: AnalyzeRequest, server: string, key: string, hash: string, own: boolean): Promise<AnalyzeReply> {
  if (slots) slots--;
  else await new Promise<void>(resolve => waiting.push(resolve));
  try {
    for (let attempt = 0; ; attempt++) {
      const s = await getSettings();
      if (!canScan(s, payload.platform) || s.serverUrl !== server || (own && !s.scanOwnMessages)
        || (!s.analyzeImages && payload.images.length)) {
        return { ok: false, error: 'DISABLED', status: 0 };
      }
      if (!attempt) {
        const hit = await exclusive(() => cacheGet(key, payload.links)).catch(() => null);
        if (hit) return { ok: true, result: hit, cached: true, contentHash: hash };
      }
      if (Date.now() < pausedUntil) return { ok: false, error: 'RATE_LIMITED', status: 429 };
      try {
        const result = await postAnalyze(server, payload);
        await exclusive(async () => {
          await cacheSet(key, result, payload.links).catch(() => undefined);
          await bumpStats(result.risk_level !== 'safe');
        }).catch(() => undefined);
        return { ok: true, result, cached: false, contentHash: hash };
      } catch (e) {
        const status = e instanceof ApiError ? e.status : 0;
        if (status === 429) pausedUntil = Date.now() + RATE_LIMIT_PAUSE_MS;
        if (attempt || ![0, 500, 502, 504].includes(status)) {
          console.warn('[ScamShield] analyze failed', status);
          return { ok: false, error: 'ANALYZE_FAILED', status };
        }
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));
      }
    }
  } finally {
    const next = waiting.shift();
    if (next) next();
    else slots++;
  }
}

export async function analyze(payload: AnalyzeRequest, own = false): Promise<AnalyzeReply> {
  const s = await getSettings();
  if (!canScan(s, payload.platform) || (own && !s.scanOwnMessages) || (!s.analyzeImages && payload.images.length)) {
    return { ok: false, error: 'DISABLED', status: 0 };
  }
  const hash = await contentHash(payload);
  const key = await sha256(JSON.stringify([s.serverUrl, hash, own]));
  const current = pending.get(key);
  if (current) return current;
  const work = dispatch(payload, s.serverUrl, key, hash, own).finally(() => pending.delete(key));
  pending.set(key, work);
  return work;
}
