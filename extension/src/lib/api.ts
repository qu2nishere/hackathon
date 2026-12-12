import { isValidServerUrl } from './serverUrl';
import { CLIENT_API_KEY, CLIENT_VERSION, IMAGE_TIMEOUT_MS, REQUEST_TIMEOUT_MS } from './constants';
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
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Client-Version': CLIENT_VERSION,
        'X-Api-Key': CLIENT_API_KEY,
        ...(init.headers ?? {}),
      },
    });
    if (!res.ok) throw new ApiError(res.status, res.statusText);
    return (res.status === 204 ? undefined : await res.json()) as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, 'Không thể kết nối máy chủ'); // 0 = mạng lỗi / timeout
  } finally {
    clearTimeout(timer);
  }
}

function base(serverUrl: string): string {
  if (!isValidServerUrl(serverUrl)) throw new ApiError(400, 'Địa chỉ máy chủ không hợp lệ');
  return new URL(serverUrl).href.replace(/\/+$/, '');
}

export const analyzeTimeout = (body: AnalyzeRequest) => REQUEST_TIMEOUT_MS + IMAGE_TIMEOUT_MS * body.images.length;

export const postAnalyze = (serverUrl: string, body: AnalyzeRequest) =>
  request<AnalyzeResponse>(`${base(serverUrl)}/v1/analyze`, { method: 'POST', body: JSON.stringify(body) },
    analyzeTimeout(body));

export const postFeedback = (serverUrl: string, body: FeedbackRequest) =>
  request<void>(`${base(serverUrl)}/v1/feedback`, { method: 'POST', body: JSON.stringify(body) });

export const getHealth = (serverUrl: string) =>
  request<HealthResponse>(`${base(serverUrl)}/health`, { method: 'GET' }, 4000);
