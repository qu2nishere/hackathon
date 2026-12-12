import type { AnalyzeRequest, AnalyzeResponse, FeedbackRequest, HealthResponse } from './types';

export type ExtMessage =
  | { type: 'ANALYZE'; payload: AnalyzeRequest; cacheKey: string }
  | { type: 'FEEDBACK'; payload: FeedbackRequest }
  | { type: 'HEALTH' };

export type AnalyzeReply =
  | { ok: true; result: AnalyzeResponse; cached: boolean }
  | { ok: false; error: string; status: number };

export type HealthReply = { ok: true; health: HealthResponse } | { ok: false; error: string };
export type FeedbackReply = { ok: boolean };
