import type { AnalyzeRequest, AnalyzeResponse, FeedbackRequest, HealthResponse, ImagePayload, Platform } from './types';

export type ExtMessage =
  | { type: 'ANALYZE'; payload: AnalyzeRequest; cacheKey: string }
  | { type: 'FEEDBACK'; payload: FeedbackRequest }
  | { type: 'HEALTH' };

export type ContentMessage = { type: 'GET_LATEST_MESSAGE' };

export type LatestMessageReply =
  | { ok: true; platform: Platform; text: string; links: string[]; images: ImagePayload[] }
  | { ok: false };

export type AnalyzeReply =
  | { ok: true; result: AnalyzeResponse; cached: boolean }
  | { ok: false; error: string; status: number };

export type HealthReply = { ok: true; health: HealthResponse } | { ok: false; error: string };
export type FeedbackReply = { ok: boolean };
