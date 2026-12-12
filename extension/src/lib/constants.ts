export const CLIENT_VERSION = '0.1.0';
export const DEFAULT_SERVER_URL: string = import.meta.env.WXT_SERVER_URL ?? 'http://localhost:8000';
export const CLIENT_API_KEY: string = import.meta.env.WXT_API_KEY ?? '';

export const PLATFORM_MATCHES = [
  'https://chat.zalo.me/*',
  'https://*.facebook.com/*',
  'https://messenger.com/*',
  'https://*.messenger.com/*',
  'https://www.instagram.com/*',
  'https://discord.com/*',
];

// Observer
export const DEBOUNCE_MS = 300;
export const INITIAL_SCAN_LIMIT = 5;
export const CONTAINER_RETRY_MS = 1000;
export const CONTAINER_MAX_RETRIES = 30;

// Trích xuất
export const MAX_TEXT_LENGTH = 500;
export const MAX_LINKS = 5;
export const MAX_IMAGES = 3;
export const SCAN_LIMIT_NOTICE =
  `Tiện ích nạp tối đa ${INITIAL_SCAN_LIMIT} tin đến gần nhất. Mỗi lần kiểm tra chỉ gửi tối đa ${MAX_TEXT_LENGTH} ký tự và ${MAX_IMAGES} ảnh.`;
export const MIN_IMAGE_SIDE = 80;
export const IMAGE_MAX_EDGE = 1280;
export const IMAGE_QUALITY = 0.8;
export const IMAGE_MAX_BYTES = 1.5 * 1024 * 1024;

// Mạng & cache
export const REQUEST_TIMEOUT_MS = 8000;
// The server reads text in each image (OCR, up to OCR_TIMEOUT_S = 8 s, images one at a time) and loads
// the OCR model on first use: give a request with images more time, and never retry it on a timeout.
export const IMAGE_TIMEOUT_MS = 12_000;
export const RETRY_DELAY_MS = 3000;
export const RATE_LIMIT_PAUSE_MS = 30_000;
export const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
export const CACHE_MAX_ENTRIES = 500;

export const CATEGORY_LABEL: Record<string, string> = {
  none: 'Không phát hiện lừa đảo',
  impersonation_bank: 'Giả danh ngân hàng / ví điện tử',
  impersonation_authority: 'Giả danh cơ quan chức năng',
  impersonation_delivery: 'Giả danh giao hàng / sàn TMĐT',
  fake_job: 'Tuyển dụng / việc làm giả',
  investment: 'Đầu tư lừa đảo',
  prize_scam: 'Trúng thưởng giả',
  loan_scam: 'Cho vay lừa đảo',
  borrow_money: 'Mượn tiền (có thể tài khoản bị chiếm)',
  phishing_account: 'Đánh cắp tài khoản / OTP',
  romance: 'Lừa đảo tình cảm',
  shopping: 'Lừa đảo mua bán',
  other_scam: 'Lừa đảo khác',
};
