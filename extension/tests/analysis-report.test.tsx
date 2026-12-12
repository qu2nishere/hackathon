import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { AnalysisReport } from '@/components/AnalysisReport';
import type { AnalyzeResponse } from '@/lib/types';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const result: AnalyzeResponse = {
  request_id: 'r', risk_level: 'dangerous', risk_score: 0.97, category: 'fake_job', advice: '', reasons: [],
  text_analysis: null, url_analysis: [], image_analysis: [], model_version: 'test', processing_ms: 1,
  text_report: {
    model_input: 'Chị xem giúp em, đăng ký tại urltoken', model_used: true, skipped_reason: null,
    scam_probability: 0.82, category: 'fake_job', risk_level: 'dangerous', risk_score: 0.85,
    reasons: [{ code: 'TEXT_MODEL_SCAM', message: 'Nội dung giống tin nhắn lừa đảo tuyển dụng giả (độ tin cậy 82%)', weight: 0.7 }],
  },
  image_reports: [
    {
      index: 0, ocr_text: 'TUYỂN CTV nạp 500k', model_input: 'TUYỂN CTV nạp 500k', text_scam_probability: 0.91,
      ai_generated: { probability: 0.88, is_ai: true, threshold: 0.711, model_version: 'clip' },
      qr_payloads: [], links: ['https://ctv-online.top'], skipped_reason: null,
      risk_level: 'dangerous', risk_score: 0.9,
      reasons: [{ code: 'IMAGE_AI_GENERATED', message: 'Ảnh có dấu hiệu được tạo bằng AI (88%)', weight: 0.1 }],
    },
    {
      index: 1, ocr_text: '', model_input: '', text_scam_probability: null, ai_generated: null, qr_payloads: [],
      links: [], skipped_reason: 'Server chưa bật đọc chữ trong ảnh (OCR)', risk_level: 'safe', risk_score: 0, reasons: [],
    },
  ],
  link_report: [
    { url: 'https://quanan.com', final_url: 'https://quanan.com', domain: 'quanan.com',
      sources: [{ kind: 'message', image_index: null }], risk_level: 'safe', risk_score: 0, flags: [],
      domain_age_days: null, reasons: [] },
    { url: 'https://ctv-online.top', final_url: 'https://ctv-online.top', domain: 'ctv-online.top',
      sources: [{ kind: 'image', image_index: 0 }], risk_level: 'suspicious', risk_score: 0.4, flags: ['NEW_DOMAIN'],
      domain_age_days: 5, reasons: [{ code: 'URL_NEW_DOMAIN', message: "Tên miền 'ctv-online.top' mới được đăng ký 5 ngày", weight: 0.2 }] },
  ],
};

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const render = async (r: AnalyzeResponse, cached = false) => act(async () => {
  root.render(React.createElement(AnalysisReport, {
    result: r, cached, images: [{ mime: 'image/jpeg', data: 'AAAA' }, { mime: 'image/png', data: 'BBBB' }],
  }));
});

it('shows plain-language sections for text, images, and links while hiding developer jargon', async () => {
  await render(result);
  const text = host.textContent ?? '';
  expect(text).toContain('Nội dung tin nhắn');
  expect(text).toContain('Nội dung giống tin nhắn lừa đảo tuyển dụng giả');
  expect(text).toContain('Hình ảnh đi kèm');
  expect(text).toContain('Đường link tìm thấy');

  // Developer terms and internal debug artifacts must never be shown to everyday users.
  expect(text).not.toContain('viSoBERT');
  expect(text).not.toContain('CLIP');
  expect(text).not.toContain('urltoken');
  expect(text).not.toContain('Chưa có mô hình');
  expect(text).not.toContain('Server chưa bật đọc chữ trong ảnh (OCR)');

  const img0 = host.querySelector('[data-testid="image-report-0"]')!.textContent ?? '';
  expect(img0).toContain('Ảnh 1');
  expect(img0).toContain('Ảnh có dấu hiệu được tạo bằng AI');
  expect(img0).toContain('TUYỂN CTV nạp 500k');

  const img1 = host.querySelector('[data-testid="image-report-1"]')!.textContent ?? '';
  expect(img1).toContain('Chưa phát hiện dấu hiệu lừa đảo trong hình ảnh này');
  expect(host.querySelector<HTMLImageElement>('img[alt="Ảnh 1"]')!.src).toBe('data:image/jpeg;base64,AAAA');

  const links = [...host.querySelectorAll('[data-testid="link-report"]')].map((n) => n.textContent ?? '');
  expect(links[0]).toContain('ctv-online.top'); // riskiest first
  expect(links[0]).toContain('Trong ảnh 1');
  expect(links[0]).toContain('5 ngày');
  expect(links[1]).toContain('Trong tin nhắn');
});

it('explains link-only messages cleanly and renders server text as text, not HTML', async () => {
  await render({
    ...result, image_reports: [], link_report: [],
    text_report: { ...result.text_report!, model_used: false, scam_probability: null,
      skipped_reason: 'Tin nhắn chỉ có link', flagged_excerpt: '<img src=x onerror=alert(1)>' },
  }, true);
  expect(host.textContent).toContain('Tin nhắn này chỉ chứa đường link');
  expect(host.textContent).toContain('Kết quả được lấy lại từ lần kiểm tra trước');
  expect(host.querySelector('img[src="x"]')).toBeNull();
});

it('renders nothing for an older server without reports', async () => {
  await render({ ...result, text_report: undefined, image_reports: undefined, link_report: undefined });
  expect(host.querySelector('[data-testid="analysis-report"]')).toBeNull();
});

it('renders a real server response (contract: server/app/schemas.py <-> lib/types.ts) without developer jargon', async () => {
  // Saved from POST /v1/analyze: message with a link + one image whose OCR text has an evasive link
  const fixture = (await import('./fixtures/analyze-response.json')).default as unknown as AnalyzeResponse;
  await render(fixture);
  const text = host.textContent ?? '';
  expect(text).not.toContain('urltoken');
  expect(text).not.toContain('CLIP');
  expect(text).not.toContain('viSoBERT');
  expect(text).toContain('Ảnh có dấu hiệu được tạo bằng AI');
  const links = [...host.querySelectorAll('[data-testid="link-report"]')].map((n) => n.textContent ?? '');
  expect(links.some((l) => l.includes('viec-lam-them.xyz') && l.includes('Trong tin nhắn'))).toBe(true);
  expect(links.some((l) => l.includes('ctv-viec-nhe.top') && l.includes('Trong ảnh 1'))).toBe(true);
  expect(links.every((l) => l.includes('Chưa xác minh') && !l.includes('An toàn'))).toBe(true);
});

it('shows the most suspicious excerpt in a long chat with humanized link placeholder', async () => {
  const base = result.text_report!;
  await render({ ...result, text_report: {
    ...base, windows: 19, flagged_excerpt: 'Chào bạn\nChúc mừng bạn trúng thưởng, nạp 50k tại urltoken',
  } });
  const box = host.querySelector('[data-testid="flagged-excerpt"]');
  expect(box?.textContent).toContain('Đoạn tin nhắn đáng chú ý nhất');
  expect(box?.textContent).toContain('nạp 50k tại [đường link]');
  expect(box?.textContent).not.toContain('urltoken');
  // a short message has no excerpt box
  await render(result);
  expect(host.querySelector('[data-testid="flagged-excerpt"]')).toBeNull();
});

it('labels an unknown site "Chưa xác minh" instead of "An toàn"', async () => {
  const [known] = result.link_report!;
  const unknown = { ...known!, url: 'https://qua-tang-abc.xyz', final_url: 'https://qua-tang-abc.xyz', domain: 'qua-tang-abc.xyz',
    risk_score: 0.15, flags: ['SUSPICIOUS_TLD'], verified: false,
    reasons: [{ code: 'URL_SUSPICIOUS_TLD', message: "Đuôi tên miền của 'qua-tang-abc.xyz' thường bị dùng cho trang lừa đảo", weight: 0.13 }] };
  await render({ ...result, link_report: [{ ...known!, verified: true }, unknown] });
  const cards = [...host.querySelectorAll('[data-testid="link-report"]')].map((n) => n.textContent ?? '');
  const u = cards.find((c) => c.includes('qua-tang-abc.xyz'))!;
  expect(u).toContain('Chưa xác minh');
  expect(u).not.toContain('An toàn');
  expect(u).toContain('Đuôi tên miền');
  expect(cards.find((c) => c.includes('quanan.com'))).toContain('An toàn');
});
