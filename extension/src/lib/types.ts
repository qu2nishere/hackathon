// Khớp document.md mục 6.2 và mục 7. Trường gửi/nhận API dùng snake_case.
export type Platform = 'zalo' | 'messenger' | 'telegram' | 'discord';
export type RiskLevel = 'safe' | 'suspicious' | 'dangerous';
export type ViewLevel = RiskLevel | 'unknown' | 'loading';

export type Category =
  | 'none' | 'impersonation_bank' | 'impersonation_authority' | 'impersonation_delivery'
  | 'fake_job' | 'investment' | 'prize_scam' | 'loan_scam' | 'borrow_money'
  | 'phishing_account' | 'romance' | 'shopping' | 'other_scam';

export interface ImageRef {
  src: string;
  el: HTMLImageElement;
}

export interface NormalizedMessage {
  id: string;
  platform: Platform;
  isIncoming: boolean;
  text: string;
  links: string[];
  images: ImageRef[];
  element: HTMLElement; // KHÔNG gửi lên server
}

export interface ImagePayload {
  data: string; // base64, không có tiền tố data:
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
}

export interface AnalyzeRequest {
  platform: Platform;
  text: string;
  links: string[];
  images: ImagePayload[];
  lang: 'vi';
  client: { version: string; mode: 'prefilter' | 'all'; prefilter_score: number };
}

export interface Reason {
  code: string;
  message: string;
  weight: number;
}

export interface UrlAnalysis {
  url: string;
  final_url: string;
  domain: string;
  risk_level: RiskLevel;
  risk_score: number;
  flags: string[];
  domain_age_days: number | null;
}

export interface AnalyzeResponse {
  request_id: string;
  risk_level: RiskLevel;
  risk_score: number;
  category: Category;
  reasons: Reason[];
  advice: string;
  text_analysis: { scam_probability: number; category: Category; category_confidence: number } | null;
  url_analysis: UrlAnalysis[];
  image_analysis: { index: number; ocr_text: string; qr_payloads: string[]; scam_probability: number }[];
  model_version: string;
  processing_ms: number;
}

export interface FeedbackRequest {
  request_id: string | null;
  user_label: 'scam' | 'not_scam';
  predicted_level: RiskLevel | null;
  content_hash: string;
  text: string | null;
  platform: Platform;
}

export interface HealthResponse {
  status: string;
  model_loaded: boolean;
  model_version: string;
  ocr_loaded: boolean;
  uptime_s: number;
}
