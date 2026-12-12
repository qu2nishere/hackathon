import { CLIENT_API_KEY, CLIENT_VERSION, REQUEST_TIMEOUT_MS } from './constants';
import type { AnalyzeRequest, AnalyzeResponse, FeedbackRequest, HealthResponse } from './types';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(url: string, init: RequestInit, timeoutMs = REQUEST_TIMEOUT_MS): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Client-Version': CLIENT_VERSION,
        'X-Api-Key': CLIENT_API_KEY,
        ...(init.headers ?? {}),
      },
    });
    if (!res.ok) throw new ApiError(res.status, await res.text().catch(() => res.statusText));
    return (res.status === 204 ? undefined : await res.json()) as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, e instanceof Error ? e.message : String(e)); // 0 = mạng lỗi / timeout
  } finally {
    clearTimeout(timer);
  }
}

const base = (serverUrl: string) => serverUrl.replace(/\/+$/, '');

export const postAnalyze = (serverUrl: string, body: AnalyzeRequest) =>
  request<AnalyzeResponse>(`${base(serverUrl)}/v1/analyze`, { method: 'POST', body: JSON.stringify(body) });

export const postFeedback = (serverUrl: string, body: FeedbackRequest) =>
  request<void>(`${base(serverUrl)}/v1/feedback`, { method: 'POST', body: JSON.stringify(body) });

export const getHealth = (serverUrl: string) =>
  request<HealthResponse>(`${base(serverUrl)}/health`, { method: 'GET' }, 4000);
