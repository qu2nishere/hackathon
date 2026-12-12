import type { AnalyzeRequest, AnalyzeResponse, FeedbackRequest, HealthResponse, ImagePayload, Platform } from './types';

export type ExtMessage =
  | { type: 'ANALYZE'; payload: AnalyzeRequest; own?: boolean }
  | { type: 'FEEDBACK'; payload: FeedbackRequest }
  | { type: 'HEALTH' }
  | { type: 'FETCH_IMAGE'; url: string; platform: Platform }
  | { type: 'TAB_ACTION'; action: ContentMessage };

export type ContentMessage =
  | { type: 'GET_LATEST_MESSAGE' }
  | { type: 'INJECT_DEMO_DOM' };

export type InjectDemoReply =
  | { ok: true; platform: Platform }
  | { ok: false; reason: string };

export type LiveMessageUpdate = {
  type: 'LATEST_MESSAGE_UPDATED';
  platform: Platform;
  text: string;
  links: string[];
  images: ImagePayload[];
};

export type LatestMessageReply =
  | { ok: true; platform: Platform; hasMessage: boolean; text: string; links: string[]; images: ImagePayload[] }
  | { ok: false; reason?: string };

export type FetchImageReply = { ok: true; image: ImagePayload } | { ok: false };

export type AnalyzeReply =
  | { ok: true; result: AnalyzeResponse; cached: boolean; contentHash: string }
  | { ok: false; error: string; status: number };

export type HealthReply = { ok: true; health: HealthResponse } | { ok: false; error: string };
export type FeedbackReply = { ok: boolean };
