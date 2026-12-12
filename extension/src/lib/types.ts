// Khớp document.md mục 6.2 và mục 7. Trường gửi/nhận API dùng snake_case.
export type Platform = 'zalo' | 'messenger' | 'instagram' | 'discord';
export type RiskLevel = 'safe' | 'suspicious' | 'dangerous';
export type ViewLevel = RiskLevel | 'unknown' | 'loading';

export type Category =
  | 'none' | 'impersonation_bank' | 'impersonation_authority' | 'impersonation_delivery'
  | 'fake_job' | 'investment' | 'prize_scam' | 'loan_scam' | 'borrow_money'
  | 'phishing_account' | 'romance' | 'shopping' | 'other_scam';

export interface ImageRef {
  src: string;
  el?: HTMLImageElement | null;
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
  client: { version: string };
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

/** Report 1: text model (viSoBERT) on the message text. */
export interface TextReport {
  /** Text given to the model: unknown links -> "urltoken", well-known links cut out. Never cached. */
  model_input: string;
  model_used: boolean;
  skipped_reason: string | null;
  /** Long chats are scored a few messages at a time: the piece that scored highest. Never cached. */
  flagged_excerpt?: string | null;
  /** Pieces the model scored; 1 = the whole text at once. */
  windows?: number;
  scam_probability: number | null;
  category: Category;
  risk_level: RiskLevel;
  risk_score: number;
  reasons: Reason[];
}

export interface AiImageResult {
  probability: number;
  is_ai: boolean;
  threshold: number;
  model_version: string;
}

/** Report 2: one image (OCR -> text model, CLIP AI-image detector, QR). */
export interface ImageReport {
  /** Position in AnalyzeRequest.images. */
  index: number;
  ocr_text: string;
  model_input: string;
  text_scam_probability: number | null;
  ai_generated: AiImageResult | null;
  qr_payloads: string[];
  links: string[];
  skipped_reason: string | null;
  risk_level: RiskLevel;
  risk_score: number;
  reasons: Reason[];
}

export interface LinkSource {
  kind: 'message' | 'image';
  image_index: number | null;
}

/** Report 3: one link from the message or from an image. */
export interface LinkReport {
  url: string;
  final_url: string;
  domain: string;
  sources: LinkSource[];
  risk_level: RiskLevel;
  risk_score: number;
  flags: string[];
  domain_age_days: number | null;
  reasons: Reason[];
  /** In the trusted domain list with nothing suspicious. False = an unknown site, not a checked one. */
  verified?: boolean;
}

export interface AnalyzeResponse {
  request_id: string;
  risk_level: RiskLevel;
  risk_score: number;
  category: Category;
  reasons: Reason[];
  advice: string;
  /** The three reports (document.md 7.1). Optional: older servers do not send them. */
  text_report?: TextReport | null;
  image_reports?: ImageReport[];
  link_report?: LinkReport[];
  text_analysis: { scam_probability: number; category: Category; category_confidence: number } | null;
  url_analysis: UrlAnalysis[];
  image_analysis: { index: number; ocr_text: string; qr_payloads: string[]; scam_probability: number }[];
  model_version: string;
  ai_image_model_version?: string | null;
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
  ai_image_loaded?: boolean;
  ai_image_model_version?: string | null;
  uptime_s: number;
}
