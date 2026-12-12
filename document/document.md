# ĐẶC TẢ DỰ ÁN: HỆ THỐNG CẢNH BÁO LỪA ĐẢO QUA TIN NHẮN (Hackathon 2026)

> **Tên mã dự án:** `ScamShield` (tên tạm, có thể đổi)
> **Phiên bản tài liệu:** 2.4.2 — 13/12/2026
> **Trạng thái:** Bản đặc tả khởi tạo, chưa có code. Bản dựng codebase chi tiết: `document/codebase.md`
> **Ngôn ngữ giao diện người dùng:** Tiếng Việt
> **Đối tượng đọc:** thành viên nhóm, mentor, giám khảo, và **trợ lý AI** được nạp file này làm ngữ cảnh

---

## 0. Cách dùng tài liệu này

- Tài liệu này là **nguồn sự thật duy nhất (single source of truth)** của dự án. Khi code khác tài liệu, hãy sửa một trong hai và ghi lại ở mục **18. Nhật ký thay đổi**.
- Mỗi phần (Extension / Server / Model) được viết để **một người có thể làm độc lập** chỉ cần đọc: mục 1–5 (bối cảnh chung) + mục của phần mình + mục 7 (hợp đồng API).
- **Hợp đồng API ở mục 7 là ranh giới giữa các nhóm.** Không tự ý đổi tên trường hoặc kiểu dữ liệu mà không thông báo cho cả nhóm.
- Các từ **PHẢI / NÊN / CÓ THỂ** mang nghĩa: bắt buộc / khuyến nghị mạnh / tùy chọn.
- Ký hiệu ưu tiên: **P0** = bắt buộc cho demo, **P1** = nên có, **P2** = làm nếu còn thời gian.

### 0.1. Hướng dẫn dành cho trợ lý AI đọc file này
1. Đọc toàn bộ mục 1–7 trước khi viết code.
2. Tuân thủ đúng cấu trúc thư mục (mục 5), schema JSON (mục 7) và quy ước code (mục 15).
3. Ưu tiên các hạng mục P0. Khi gặp điểm chưa quyết định, xem mục 17 (Câu hỏi mở) và chọn phương án mặc định được ghi ở đó, đồng thời ghi chú lại.
4. Không lưu nội dung tin nhắn người dùng vào log hay database (xem mục 10).
5. Mọi chuỗi hiển thị cho người dùng viết bằng tiếng Việt; tên biến, hàm, comment kỹ thuật viết bằng tiếng Anh.

---

## 1. Tổng quan dự án

### 1.1. Vấn đề
Lừa đảo qua tin nhắn tại Việt Nam ngày càng phổ biến: giả danh ngân hàng, công an, nhân viên giao hàng; tuyển cộng tác viên "việc nhẹ lương cao"; đầu tư tiền ảo; mượn tiền bằng tài khoản bị chiếm đoạt; gửi link giả mạo để đánh cắp tài khoản; gửi ảnh chứa mã QR hoặc thông tin chuyển khoản giả. Người dùng (đặc biệt người lớn tuổi, sinh viên) thường không nhận ra dấu hiệu kịp thời.

### 1.2. Giải pháp
Một hệ thống gồm 3 thành phần:

| # | Thành phần | Vai trò |
|---|---|---|
| 1 | **Chrome Extension** (client) | **Chỉ thu thập và hiển thị.** Đọc tin nhắn đến trên Zalo Web, Facebook Messenger Web, Instagram Direct (web), Discord Web qua DOM; lấy văn bản gốc, link trong thẻ `<a>`, ảnh; **đẩy mọi tin nhắn đến** lên server; hiển thị đúng kết quả server trả về. Client **không** chấm điểm hay quyết định tin nào đáng ngờ. |
| 2 | **Server phân tích** (backend) | **Nơi quyết định duy nhất.** Chuẩn hoá chữ chống lách, tự trích link từ văn bản, chạy luật và model, OCR ảnh, đọc QR, kiểm tra link, tổng hợp điểm rủi ro, quyết định mức cảnh báo và trả kết quả kèm lý do. |
| 3 | **Mô hình AI** (huấn luyện trên Kaggle) | Phân loại tin nhắn tiếng Việt thành lừa đảo / không lừa đảo (kèm loại lừa đảo). Huấn luyện **offline** trên Kaggle, xuất file model để server nạp. |

> ⚠️ **Nguyên tắc kiến trúc: client mỏng, server quyết định.** Mọi logic nhận diện (chuẩn hoá, từ khoá, luật, model, kiểm tra link, ngưỡng) chỉ nằm ở server. Lý do: kẻ lừa đảo có thể lách bộ lọc ở client bằng ký tự vô hình, chữ full-width, chữ Cyrillic…; gom logic về server thì sửa một chỗ là áp dụng cho mọi người, không phải phát hành lại extension. Xem `docs/adr/004-server-side-decision.md`.

> ⚠️ **Lưu ý kiến trúc quan trọng:** Server **KHÔNG** gọi Kaggle khi chạy. Kaggle chỉ dùng để huấn luyện. Model sau khi huấn luyện được xuất ra file (ONNX), đẩy lên Hugging Face Hub (hoặc để trong repo), và server nạp vào RAM lúc khởi động.

### 1.3. Mục tiêu
- **G1 (P0):** Phát hiện tin nhắn lừa đảo tiếng Việt với F1 ≥ 0.85 trên tập test của nhóm.
- **G2 (P0):** Cảnh báo hiển thị trong ≤ 2 giây kể từ khi tin nhắn xuất hiện (với văn bản), ≤ 5 giây (với ảnh).
- **G3 (P0):** Phát hiện link độc hại / đáng ngờ dựa trên danh sách đen và dấu hiệu.
- **G4 (P1):** Phân tích ảnh (OCR + QR).
- **G5 (P0):** Mỗi cảnh báo PHẢI kèm **lý do dễ hiểu** cho người dùng phổ thông.
- **G6 (P0):** Tôn trọng quyền riêng tư: không lưu nội dung tin nhắn, có đồng ý của người dùng.

### 1.4. Phạm vi
**Trong phạm vi:**
- Trình duyệt Chrome / Edge / Brave trên máy tính (Chromium, Manifest V3).
- 4 nền tảng web: `chat.zalo.me`, `www.facebook.com/messages` + `www.messenger.com`, `www.instagram.com/direct` (tin nhắn Instagram), `discord.com/channels`. Telegram Web đã bỏ từ v2.4.
- Tin nhắn tiếng Việt (có thể lẫn tiếng Anh, teencode, không dấu).

**Ngoài phạm vi (không làm trong hackathon):**
- Ứng dụng điện thoại, ứng dụng desktop native của Zalo/Messenger/Instagram/Discord; Telegram (bỏ từ v2.4).
- Gửi tin nhắn hoặc chặn người gửi thay người dùng.
- Phân tích cuộc gọi, tin nhắn thoại, video.
- Tin nhắn mã hoá đầu-cuối mà DOM không hiển thị nội dung.

### 1.5. Người dùng mục tiêu (persona)
- **Cô Lan, 55 tuổi:** dùng Zalo Web ở văn phòng, ít hiểu công nghệ → cần cảnh báo to, rõ, ngắn gọn.
- **Minh, 20 tuổi, sinh viên:** dùng Messenger, Discord → hay gặp lừa đảo tuyển CTV, game, NFT.
- **Admin cộng đồng Discord:** muốn phát hiện link độc trong nhóm.

---

## 2. Thuật ngữ

| Thuật ngữ | Giải thích |
|---|---|
| **Content script** | File JS của extension được chèn vào trang web (Zalo, Messenger…), có quyền đọc DOM. |
| **Service worker / background** | Script nền của extension MV3, xử lý gọi API, cache, không đọc được DOM. |
| **Adapter** | Module riêng cho từng nền tảng, chuyển DOM của nền tảng đó thành định dạng tin nhắn chung `NormalizedMessage`. |
| **Chuẩn hoá chống lách** | Bước đầu tiên của server: đưa chữ về một dạng thống nhất (NFKC, xoá ký tự vô hình, đổi chữ Cyrillic/Greek trông giống chữ Latin) trước khi chạy luật và model. |
| **Điều kiện gửi** | Các điều kiện **không dựa trên nội dung** mà client dùng để bỏ qua tin (tin của mình, tin rỗng, tin đã gửi). |
| **Risk score** | Điểm rủi ro 0.0–1.0 do server trả về. |
| **Risk level** | Mức rủi ro: `safe` / `suspicious` / `dangerous`. |
| **OCR** | Nhận dạng chữ trong ảnh. |
| **PhoBERT / viSoBERT** | Mô hình ngôn ngữ tiền huấn luyện cho tiếng Việt. |
| **ONNX** | Định dạng model trung lập, chạy nhanh trên CPU bằng ONNX Runtime. |
| **Typosquatting** | Tên miền nhái gần giống tên miền thật (vd. `vietcornbank.com`). |
| **Punycode** | Tên miền chứa ký tự Unicode được mã hoá dạng `xn--...`, hay dùng để giả mạo. |

---

## 3. Kiến trúc tổng thể

### 3.1. Sơ đồ thành phần

```mermaid
flowchart LR
  subgraph Browser["Trình duyệt người dùng"]
    P[Trang Zalo / Messenger / Instagram / Discord]
    CS[Content Script + Adapter]
    UI[Badge cảnh báo - Shadow DOM]
    BG[Service Worker: gọi API, cache]
    POP[Popup cài đặt]
    P -- DOM --> CS --> BG
    BG -- kết quả --> CS --> UI
    POP <--> BG
  end

  subgraph Server["Server FastAPI"]
    API[API /v1/analyze]
    NORM[Chuẩn hoá chống lách + trích link từ văn bản]
    RUL[Luật]
    TXT[Text Classifier - ONNX]
    OCR[OCR - CRAFT + VietOCR]
    QR[QR Decoder]
    URL[URL Checker]
    FUS[Bộ tổng hợp điểm + lý do]
    API --> NORM --> TXT & RUL & URL
    API --> OCR & QR
    OCR --> NORM
    QR --> URL
    TXT & RUL & URL --> FUS --> API
  end

  subgraph Offline["Huấn luyện offline"]
    K[Kaggle Notebook] --> HF[(Hugging Face Hub: model.onnx)]
  end

  BG -- HTTPS JSON --> API
  HF -. tải khi khởi động .-> TXT
  URL -. tra cứu .-> GSB[(Google Safe Browsing / PhishTank / blacklist)]
```

### 3.2. Luồng xử lý một tin nhắn (sequence)

1. Tin nhắn mới xuất hiện trong DOM → `MutationObserver` của content script phát hiện.
2. Adapter của nền tảng trích xuất `NormalizedMessage`: **văn bản gốc** (không sửa đổi), link trong thẻ `<a href>`, ảnh, chiều đến/đi.
3. Client chỉ bỏ qua theo **điều kiện gửi không dựa trên nội dung** (mục 6.6): tin do chính người dùng gửi, tin rỗng, tin đã gửi (trùng hash), nền tảng đang bị tắt, chưa đồng ý quyền riêng tư.
4. **Mọi tin còn lại đều được gửi lên server**, kể cả tin trông bình thường. Client không chấm điểm, không lọc theo từ khoá.
5. Content script gửi message cho service worker (`chrome.runtime.sendMessage`).
6. Service worker kiểm tra cache (theo hash) → nếu chưa có, đưa vào hàng đợi (tối đa 3 request song song) và gọi `POST /v1/analyze`.
7. Server xử lý toàn bộ (mục 8): chuẩn hoá chống lách → trích link từ văn bản → luật + model + kiểm tra link + OCR/QR → tổng hợp điểm → **quyết định mức rủi ro**.
8. Service worker lưu cache, trả kết quả về content script.
9. Content script hiển thị **đúng** mức server trả về: `safe` → không hiện gì (hoặc chấm xanh nếu bật cài đặt); `suspicious`/`dangerous` → badge; `dangerous` → thêm viền đỏ và chặn click link nguy hiểm.
10. Người dùng có thể bấm **"Báo sai"** → gửi `POST /v1/feedback` (chỉ kèm nội dung khi người dùng đồng ý).

### 3.3. Nguyên tắc thiết kế
- **Fail-safe:** server lỗi / mất mạng → extension không làm hỏng trang chat, chỉ hiện biểu tượng xám "Chưa kiểm tra được".
- **Giải thích được:** mọi kết quả có danh sách `reasons`.
- **Client mỏng, server quyết định:** client không chứa logic nhận diện. Mọi thay đổi về luật, ngưỡng, chống lách chỉ cần sửa và deploy server.
- **Tối thiểu dữ liệu:** gửi nội dung tin đến nhưng **không** gửi tên người gửi, avatar, ID cuộc trò chuyện; server không lưu nội dung.
- **Tách rời:** adapter từng nền tảng độc lập; hỏng adapter Zalo không ảnh hưởng Discord.

---

## 4. Bộ công nghệ (Tech stack)

### 4.1. Extension
| Thành phần | Công nghệ |
|---|---|
| Nền tảng | Chrome Extension **Manifest V3** |
| Ngôn ngữ | **TypeScript** |
| Build | **WXT** |
| UI popup & options | **React + Tailwind CSS** |
| Badge trong trang | **Shadow DOM** + CSS thuần (không dùng Tailwind bên trong trang chat) |
| Lưu trữ | `chrome.storage.local` (cài đặt, cache), `chrome.storage.session` (cache tạm) |
| Test | **Vitest** + **jsdom** (unit), **Playwright** (E2E, P2) |
| Lọc cục bộ nâng cao (P2) | **transformers.js** / **ONNX Runtime Web** |

### 4.2. Server
| Thành phần | Công nghệ |
|---|---|
| Ngôn ngữ / framework | **Python 3.11 + FastAPI + Uvicorn** |
| Validate dữ liệu | **Pydantic v2** |
| Chạy model | **ONNX Runtime** (CPU), **tokenizers / transformers** (tokenizer) |
| Tiền xử lý tiếng Việt | **underthesea** hoặc **pyvi** (tách từ cho PhoBERT) |
| OCR | **CRAFT (EasyOCR) + VietOCR** (`document/ocr.md`) |
| QR | **pyzbar** (cần `libzbar0`) hoặc **OpenCV** `QRCodeDetector` |
| Xử lý ảnh | **Pillow**, **numpy** |
| Kiểm tra link | **httpx**, **tldextract**, **python-whois**, **rapidfuzz** (so khớp tên miền nhái), Google Safe Browsing API v4 |
| Cache / rate-limit | `cachetools` (TTL, trong RAM) cho demo; **Redis** (P2); **slowapi** |
| Cấu hình | **pydantic-settings** + file `.env` |
| Test | **pytest**, **httpx** TestClient |
| Đóng gói / deploy | **Docker**; **Hugging Face Spaces** (Docker) / **Render** / **Railway** |

### 4.3. Huấn luyện model
| Thành phần | Công nghệ |
|---|---|
| Môi trường | **Kaggle Notebook** (GPU T4/P100 miễn phí) |
| Xử lý dữ liệu | **pandas**, **scikit-learn** |
| Baseline | TF-IDF + Logistic Regression / LinearSVC |
| Model chính | **PyTorch + Hugging Face Transformers**: `vinai/phobert-base` hoặc `uitnlp/visobert` |
| Xuất model | **Optimum** → ONNX, lượng tử hoá INT8 |
| Lưu model | **Hugging Face Hub** (repo model riêng tư hoặc công khai) |
| Gán nhãn | **Label Studio** hoặc Google Sheets |

### 4.4. Công cụ nhóm
GitHub (monorepo), GitHub Issues/Projects, GitHub Actions (P2), Postman/Swagger, Figma (thiết kế badge, P2).

---

## 5. Cấu trúc thư mục (monorepo)

```
Hackathon2026/
├── document/
│   └── document.md              # Tài liệu này
├── extension/
│   ├── wxt.config.ts            # Cấu hình WXT, sinh manifest.json
│   ├── package.json
│   ├── vite.config.ts
│   ├── src/
│   │   ├── background/
│   │   │   ├── index.ts         # Service worker: nhận message, gọi API
│   │   │   ├── api.ts           # Client gọi server
│   │   │   └── cache.ts         # Cache kết quả theo hash
│   │   ├── content/
│   │   │   ├── index.ts         # Điểm vào: chọn adapter theo hostname
│   │   │   ├── observer.ts      # MutationObserver + debounce
│   │   │   ├── adapters/
│   │   │   │   ├── types.ts     # Interface PlatformAdapter
│   │   │   │   ├── zalo.ts
│   │   │   │   ├── messenger.ts
│   │   │   │   ├── instagram.ts
│   │   │   │   └── discord.ts
│   │   │   ├── extract/
│   │   │   │   ├── links.ts     # Lấy href của thẻ <a> (giải mã link bọc)
│   │   │   │   └── images.ts    # Lấy ảnh, blob → base64, resize
│   │   │   └── ui/
│   │   │       ├── badge.ts     # Badge trong Shadow DOM
│   │   │       ├── banner.ts    # Banner cảnh báo nguy hiểm
│   │   │       └── styles.css
│   │   ├── popup/               # React: bật/tắt, thống kê
│   │   ├── options/             # React: cài đặt chi tiết, đồng ý quyền riêng tư
│   │   ├── shared/
│   │   │   ├── types.ts         # NormalizedMessage, AnalyzeRequest/Response
│   │   │   ├── constants.ts
│   │   │   └── hash.ts
│   │   └── assets/icons/
│   └── tests/
├── server/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── .env.example
│   ├── app/
│   │   ├── main.py              # Khởi tạo FastAPI, nạp model
│   │   ├── config.py            # Settings
│   │   ├── api/
│   │   │   ├── v1_analyze.py
│   │   │   ├── v1_feedback.py
│   │   │   └── health.py
│   │   ├── schemas.py           # Pydantic models (khớp mục 7)
│   │   ├── services/
│   │   │   ├── text_classifier.py
│   │   │   ├── preprocess.py    # Chuẩn hoá chống lách, teencode, che thực thể
│   │   │   ├── link_extract.py  # Trích link từ văn bản (hỗ trợ tên miền Unicode)
│   │   │   ├── ocr.py
│   │   │   ├── qr.py
│   │   │   ├── url_checker.py
│   │   │   ├── rules.py         # Luật dấu hiệu phía server
│   │   │   └── fusion.py        # Tổng hợp điểm + lý do
│   │   ├── data/
│   │   │   ├── ten_mien_tin_nhiem.csv # Tên miền chính thức, web phổ biến, tên thương hiệu
│   │   │   ├── blacklist_domains.txt
│   │   │   └── shorteners.txt
│   │   └── utils/
│   ├── models/                  # (gitignore) model.onnx tải về
│   └── tests/
├── training/
│   ├── notebooks/
│   │   ├── 01_eda.ipynb
│   │   ├── 02_baseline_tfidf.ipynb
│   │   ├── 03_finetune_phobert.ipynb
│   │   └── 04_export_onnx.ipynb
│   ├── data/
│   │   ├── raw/                 # Dữ liệu thô (gitignore nếu nhạy cảm)
│   │   ├── processed/
│   │   │   ├── train.csv
│   │   │   ├── val.csv
│   │   │   └── test.csv
│   │   └── LABELING_GUIDE.md
│   ├── scripts/
│   │   ├── clean.py
│   │   ├── augment_llm.py
│   │   └── split.py
│   └── MODEL_CARD.md
├── demo/
│   ├── scenarios.md             # Kịch bản demo
│   └── sample_messages.json
├── .gitignore
└── README.md
```

---

## 6. Đặc tả Chrome Extension

### 6.1. Manifest (yêu cầu)
```json
{
  "manifest_version": 3,
  "name": "ScamShield - Cảnh báo lừa đảo",
  "version": "0.1.0",
  "description": "Cảnh báo tin nhắn, hình ảnh và đường link lừa đảo trên Zalo, Messenger, Instagram, Discord.",
  "permissions": ["storage"],
  "host_permissions": [
    "https://chat.zalo.me/*",
    "https://www.facebook.com/*",
    "https://www.messenger.com/*",
    "https://www.instagram.com/*",
    "https://*.cdninstagram.com/*",
    "https://discord.com/*",
    "https://<SERVER_DOMAIN>/*"
  ],
  "background": { "service_worker": "src/background/index.ts", "type": "module" },
  "content_scripts": [{
    "matches": [
      "https://chat.zalo.me/*",
      "https://www.facebook.com/*",
      "https://www.messenger.com/*",
      "https://www.instagram.com/*",
      "https://discord.com/*"
    ],
    "js": ["src/content/index.ts"],
    "run_at": "document_idle"
  }],
  "action": { "default_popup": "src/popup/index.html" },
  "options_page": "src/options/index.html"
}
```
- KHÔNG xin quyền `<all_urls>`, `tabs`, `history`, `cookies`.
- Ảnh cần fetch từ CDN (vd. `*.fbcdn.net`, `cdn.discordapp.com`, `*.zdn.vn`) — thêm vào `host_permissions` nếu cần fetch từ service worker; ưu tiên chuyển ảnh sang base64 **trong content script** (vẽ lên canvas) để không cần thêm quyền.

### 6.2. Kiểu dữ liệu chung (`src/shared/types.ts`)
```ts
export type Platform = "zalo" | "messenger" | "instagram" | "discord";

export interface NormalizedMessage {
  id: string;              // ID ổn định: data-id của DOM nếu có, ngược lại = hash(text + timestamp)
  platform: Platform;
  isIncoming: boolean;     // true nếu tin do người khác gửi
  text: string;            // Văn bản đã gộp, đã trim, giữ nguyên dấu
  links: string[];         // URL tuyệt đối, đã bỏ trùng
  images: ImageRef[];      // Ảnh đính kèm trong tin
  element: HTMLElement;    // Phần tử DOM của bong bóng tin (KHÔNG gửi lên server)
  timestamp?: number;
}

export interface ImageRef {
  src: string;             // http(s) hoặc blob:
  width?: number;
  height?: number;
}

export type RiskLevel = "safe" | "suspicious" | "dangerous" | "unknown";
```

### 6.3. Interface Adapter (`adapters/types.ts`)
```ts
export interface PlatformAdapter {
  platform: Platform;
  /** Trả về true nếu URL hiện tại thuộc nền tảng này */
  matches(location: Location): boolean;
  /** Phần tử gốc chứa danh sách tin nhắn để observe; null nếu chưa tải xong */
  getMessageContainer(): HTMLElement | null;
  /** Từ một node mới được thêm, tìm các bong bóng tin nhắn bên trong */
  findMessageElements(root: Node): HTMLElement[];
  /** Chuyển một bong bóng thành NormalizedMessage; null nếu không phải tin hợp lệ */
  parse(el: HTMLElement): NormalizedMessage | null;
  /** Vị trí để chèn badge */
  getBadgeAnchor(el: HTMLElement): HTMLElement;
}
```

### 6.4. Hướng dẫn viết adapter cho từng nền tảng
> ⚠️ **DOM của các nền tảng thay đổi thường xuyên.** Không phụ thuộc vào class name bị mã hoá (vd. `x1n2onr6`, `_a9zs`). Ưu tiên theo thứ tự: `data-*` attribute → `role` / `aria-*` → cấu trúc cây → text pattern. Mỗi adapter PHẢI gom toàn bộ selector vào **một object `SELECTORS` ở đầu file** để dễ sửa khi nền tảng cập nhật.

| Nền tảng | Độ ổn định DOM | Gợi ý xác định tin nhắn | Gợi ý xác định tin đến/đi |
|---|---|---|---|
| **Discord** | Cao (ưu tiên làm đầu) | `li[id^="chat-messages-"]`, nội dung trong `[id^="message-content-"]` | So sánh tên tác giả với tên người dùng hiện tại (lấy từ panel tài khoản); trong kênh nhóm coi mọi tin không phải của mình là `incoming` |
| **Zalo Web** (đối chiếu DOM thật 12/12/2026) | Trung bình | Mỗi tin = `[data-component="message-content-view"]` (không lấy thêm `.chat-message` bọc ngoài, sẽ đọc trùng); chữ trong `[data-component="message-text-content"]`; ảnh `img.zimg-el`. Bỏ thanh cảm xúc ẩn (`.message-reaction-container`, mã `/-strong`, `:>`…), giờ gửi, avatar | Tin nhận có `data-id*="ReceivedMsg"`; không có dấu này thì coi là tin của mình |
| **Instagram Direct** (`www.instagram.com/direct`, từ v2.4, đối chiếu DOM thật 12/12/2026) | Thấp (class sinh tự động) | Khung chat `[data-pagelet="IGDMessagesList"]` (danh sách hội thoại và ô soạn tin là pagelet khác, không đọc); mỗi tin `[role="article"]`, chữ trong `[role="presentation"]`; bỏ nút thao tác (`[data-igd-message-actions-hidden]`), cảm xúc, ngày, dòng "replied to" và tin được trích khi trả lời | Tin của người kia có ô ảnh đại diện (trống hoặc `a[role="link"] img`) đứng trước cột bong bóng; tin của mình không có |
| **Messenger / Facebook** | Thấp (làm sau cùng) | `div[role="row"]` trong `div[role="grid"]` hoặc vùng `aria-label` chứa "Tin nhắn"/"Messages"; text trong `div[dir="auto"]` | Căn lề (bong bóng bên phải = tin đi) hoặc `aria-label` có "Bạn đã gửi"/"You sent" |

**Quy trình khi viết/sửa adapter:**
1. Mở trang, DevTools → chọn bong bóng tin → ghi lại cây DOM vào `extension/tests/fixtures/<platform>.html` (xoá thông tin cá nhân).
2. Viết unit test parse dựa trên fixture.
3. Cập nhật `SELECTORS` và ghi ngày kiểm tra vào comment.

### 6.5. Observer (`observer.ts`)
- Observe `getMessageContainer()` với `{ childList: true, subtree: true }`.
- Nếu container chưa có (SPA chưa tải xong / người dùng đổi cuộc trò chuyện) → thử lại mỗi 1s, tối đa 30 lần; đồng thời lắng nghe thay đổi URL (`popstate`, patch `history.pushState`) để gắn lại observer.
- **Debounce** 300 ms, gom các node mới rồi xử lý theo lô.
- Đánh dấu phần tử đã xử lý bằng `el.dataset.scamshieldChecked = "1"` để không xử lý lại.
- Tiện ích nạp **tối đa 10 tin đến gần nhất**. Khi có tin mới vượt giới hạn, vạch xanh tự dịch xuống. Kéo vạch có thể thu hẹp vùng chọn hoặc mở rộng đến tối đa 10 tin đến. Mỗi lần kiểm tra, phần văn bản gồm tối đa 1.000 ký tự cuối của các tin đã chọn (tính cả dấu xuống dòng), kèm tối đa 3 ảnh.
- Bỏ qua tin `isIncoming === false` (trừ khi bật cài đặt "Quét cả tin của tôi" — mặc định tắt).

### 6.6. Điều kiện gửi (không dựa trên nội dung)
Client **không có bộ lọc theo từ khoá**. Mọi tin nhắn đến đều được gửi, trừ các trường hợp sau — tất cả đều **không đọc nội dung** để quyết định:

| Bỏ qua khi | Lý do |
|---|---|
| Tin do chính người dùng gửi (`isIncoming = false`), trừ khi bật "Quét cả tin của tôi" | Quyền riêng tư |
| Tin rỗng: không có chữ, không có link, không có ảnh (sticker, emoji động…) | Không có gì để phân tích |
| Tin đã gửi rồi (trùng hash trong cache) | Tránh gửi lặp |
| Nền tảng bị tắt, extension bị tắt, hoặc chưa đồng ý quyền riêng tư | Người dùng kiểm soát |
| Tin nằm ngoài 10 tin đến gần nhất | Không gửi cả lịch sử |

- Văn bản được gửi **nguyên gốc**: client không bỏ dấu, không chuẩn hoá, không xoá ký tự lạ. Server cần thấy đúng những gì kẻ lừa đảo gửi để chống lách (mục 8.3).
- Client **không** hiển thị kết luận nào khi chưa có phản hồi từ server (chỉ "Đang kiểm tra…" hoặc "Chưa kiểm tra được").

### 6.7. Trích xuất link (`extract/links.ts`)
- Client chỉ lấy `href` của thẻ `a[href]` trong bong bóng tin (link mà ứng dụng chat đã biến thành link bấm được).
- Facebook bọc link qua `l.facebook.com/l.php?u=...` → giải mã tham số `u`. Discord / Instagram có thể có cơ chế tương tự — giải mã nếu gặp.
- Bỏ trùng, tối đa 5 link/tin.
- **Link nằm trong văn bản (không có thẻ `<a>`) do server tự trích** (mục 8.4), vì việc này cần hỗ trợ tên miền Unicode và các kiểu viết né như `abc[.]xyz`.

### 6.8. Trích xuất ảnh (`extract/images.ts`)
- Lấy `img` trong bong bóng có kích thước hiển thị ≥ 80×80 px (bỏ qua avatar, emoji, sticker).
- Chuyển sang base64 JPEG: vẽ lên `OffscreenCanvas`/`canvas`, **resize cạnh dài tối đa 1280px**, quality 0.8. Nếu canvas bị "tainted" do CORS → gửi `src` để service worker tự fetch (cần host permission) hoặc bỏ qua và ghi `unknown`.
- Tối đa 3 ảnh cho cả lần kiểm tra, mỗi ảnh ≤ 1.5 MB sau nén.

### 6.9. Giao tiếp content script ↔ service worker
```ts
// content → background
{ type: "ANALYZE", payload: AnalyzeRequest, messageId: string }
// background → content (response của sendMessage)
{ ok: true, result: AnalyzeResponse } | { ok: false, error: string }

{ type: "FEEDBACK", payload: FeedbackRequest }
{ type: "GET_SETTINGS" } / { type: "SETTINGS_CHANGED", settings }
```

### 6.10. Cache (`background/cache.ts`)
- Khoá SHA-256 phân biệt máy chủ, nền tảng, chiều tin, văn bản gốc, danh sách href và mã băm toàn bộ từng ảnh.
- Lưu `chrome.storage.session` (mất khi đóng trình duyệt), TTL 6 giờ, tối đa 500 mục (LRU).
- Chỉ lưu mã băm và kết quả rút gọn. Với link, lưu vị trí trong danh sách href và mức rủi ro. Không lưu URL đầy đủ, văn bản, ảnh, OCR hoặc QR.

### 6.11. Giao diện cảnh báo
**Badge** (chèn cạnh bong bóng tin, trong Shadow DOM):

| Mức | Màu | Biểu tượng | Nhãn |
|---|---|---|---|
| `safe` | Xanh lá (#16a34a), mặc định ẩn | ✓ | "An toàn" |
| `suspicious` | Vàng cam (#f59e0b) | ⚠ | "Đáng ngờ" |
| `dangerous` | Đỏ (#dc2626) | ⛔ | "Nguy hiểm — có thể là lừa đảo" |
| `unknown` | Xám (#9ca3af) | ? | "Chưa kiểm tra được" |
| Đang xử lý | Xám, xoay | ⏳ | "Đang kiểm tra…" |

- Bấm vào badge → mở popover: mức rủi ro, điểm (%), loại lừa đảo, **danh sách lý do** (tối đa 4 dòng), link bị gắn cờ, lời khuyên, nút **"Báo sai"** và **"Ẩn cảnh báo"**.
- Với `dangerous`: thêm viền đỏ quanh bong bóng; nếu tin có link nguy hiểm → chặn click link bằng một lớp xác nhận "Link này có dấu hiệu lừa đảo. Bạn vẫn muốn mở?".
- Lời khuyên mẫu theo loại (lưu trong `constants.ts`):
  - Giả danh ngân hàng: "Ngân hàng không bao giờ yêu cầu cung cấp OTP hay mật khẩu qua tin nhắn. Hãy gọi tổng đài chính thức in trên thẻ."
  - Giả danh công an: "Cơ quan công an không làm việc, không yêu cầu chuyển tiền qua tin nhắn hay mạng xã hội."
  - Mượn tiền: "Hãy gọi điện trực tiếp (gọi thường, có video) để xác minh người quen trước khi chuyển tiền."
  - Việc làm/CTV: "Công việc yêu cầu nạp tiền hoặc đặt cọc trước gần như chắc chắn là lừa đảo."
- Badge PHẢI không làm vỡ bố cục trang và không chặn thao tác chat bình thường.

### 6.12. Side Panel & Options
**Side Panel** có công tắc bật/tắt toàn cục; công tắc từng nền tảng; thống kê phiên (số tin đã kiểm tra, số cảnh báo); trạng thái kết nối server (xanh/đỏ).

**Options:**
- Màn hình **đồng ý quyền riêng tư** lần đầu cài (bắt buộc đồng ý mới hoạt động). Nội dung phải nói rõ: *"Mọi tin nhắn người khác gửi cho bạn trên các trang đã bật sẽ được gửi lên máy chủ ScamShield để phân tích. Máy chủ không lưu nội dung tin nhắn. Không gửi tên, ảnh đại diện hay mã cuộc trò chuyện."*
- URL server (mặc định là server production). **Chỉ chấp nhận `https://`**, riêng `http://localhost` được phép để dev.
- Bật/tắt gửi kèm hình ảnh; cho phép gửi phản hồi "Báo sai" kèm nội dung tin hay không (mặc định: chỉ gửi hash + nhãn).
- **Không có** lựa chọn "chế độ lọc": việc tin nào đáng ngờ do server quyết định.
- Ngưỡng hiển thị: ẩn badge `safe` (mặc định ẩn).

### 6.13. Cài đặt mặc định (`chrome.storage.local` key `settings`)
```json
{
  "consentGiven": false,
  "enabled": false,
  "platforms": { "zalo": true, "messenger": true, "instagram": true, "discord": true },
  "serverUrl": "https://<SERVER_DOMAIN>",
  "analyzeImages": true,
  "showSafeBadge": false,
  "scanOwnMessages": false,
  "feedbackIncludeText": false
}
```

### 6.14. Xử lý lỗi phía extension
| Tình huống | Hành vi |
|---|---|
| Server timeout (> 8s), mất mạng, HTTP 500/502/504 | Badge `unknown`, thử lại 1 lần sau 3s |
| HTTP 503 | Badge `unknown`, không thử lại |
| HTTP 429 | Badge `unknown`, tạm dừng gửi 30s |
| HTTP 4xx khác | Log `console.warn("[ScamShield]", ...)`, badge `unknown` |
| Adapter không tìm thấy container | Không làm gì, log 1 lần |
| Chưa đồng ý quyền riêng tư | Không quét, hiện chấm nhắc trên icon extension |

---

## 7. Hợp đồng API (Server ↔ Extension)

- Base URL: `https://<SERVER_DOMAIN>` (dev: `http://localhost:8000`)
- Định dạng: JSON UTF-8. Header: `Content-Type: application/json`, `X-Client-Version: 0.1.0`, `X-Api-Key: <khoá công khai của extension>` (P1, chống lạm dụng cơ bản).
- Phiên bản hoá qua tiền tố `/v1`.

### 7.1. `POST /v1/analyze`
**Request (`AnalyzeRequest`):**
```json
{
  "platform": "zalo",
  "text": "Chúc mừng bạn đã trúng thưởng iPhone 16. Truy cập http://shopee-quatang.xyz để nhận, phí ship 30k",
  "links": ["http://shopee-quatang.xyz"],
  "images": [
    { "data": "<base64 JPEG, không có tiền tố data:>", "mime": "image/jpeg" }
  ],
  "lang": "vi",
  "client": { "version": "0.1.0" }
}
```
Ràng buộc:
- `platform`: `zalo` | `messenger` | `instagram` | `discord` | `unknown` (mặc định `unknown`). Từ v2.4 không còn `telegram`: gửi giá trị này nhận lỗi 422.
- `text`: API nhận 0–5000 ký tự. Extension gửi tối đa 1.000 ký tự cuối của cả đoạn chat, tính theo điểm mã Unicode.
- `text`: văn bản **gốc**, client không chuẩn hoá.
- `links`: 0–5 phần tử, **chỉ** là `href` của thẻ `<a>`. Server tự trích thêm link từ `text` và gộp với danh sách này (tối đa 10 link sau khi gộp).
- `images`: 0–3 phần tử, mỗi ảnh ≤ 2 MB base64.
- Trường thừa (ví dụ `client.mode`, `client.prefilter_score` của extension bản cũ) được server **bỏ qua**, không báo lỗi.
- Phải có ít nhất một trong `text` (không rỗng), `links`, `images`.

**Response 200 (`AnalyzeResponse`):**
```json
{
  "request_id": "6f1c2a9e-…",
  "risk_level": "dangerous",
  "risk_score": 0.93,
  "category": "prize_scam",
  "reasons": [
    { "code": "TEXT_MODEL_SCAM", "message": "Nội dung giống tin nhắn lừa đảo trúng thưởng (độ tin cậy 91%)", "weight": 0.6 },
    { "code": "URL_TYPOSQUAT", "message": "Tên miền 'shopee-quatang.xyz' giả mạo thương hiệu Shopee", "weight": 0.3 },
    { "code": "URL_SUSPICIOUS_TLD", "message": "Đuôi tên miền '.xyz' thường bị dùng cho trang lừa đảo", "weight": 0.1 },
    { "code": "RULE_FEE_REQUEST", "message": "Yêu cầu trả phí để nhận quà", "weight": 0.2 }
  ],
  "advice": "Không truy cập link và không chuyển bất kỳ khoản phí nào. Các chương trình khuyến mãi thật chỉ được công bố trên ứng dụng/website chính thức.",
  "text_analysis": { "scam_probability": 0.91, "category": "prize_scam", "category_confidence": 0.84 },
  "url_analysis": [
    {
      "url": "http://shopee-quatang.xyz",
      "final_url": "http://shopee-quatang.xyz/",
      "domain": "shopee-quatang.xyz",
      "risk_level": "dangerous",
      "risk_score": 0.88,
      "flags": ["TYPOSQUAT:shopee", "SUSPICIOUS_TLD", "NO_HTTPS", "DOMAIN_AGE_LT_30D"],
      "domain_age_days": 6
    }
  ],
  "image_analysis": [
    { "index": 0, "ocr_text": "…", "qr_payloads": ["https://…"], "scam_probability": 0.12 }
  ],
  "model_version": "phobert-scam-v1.0-int8",
  "processing_ms": 412
}
```

**Ba báo cáo riêng (từ v2.2, thêm vào cùng response ở trên; các trường cũ vẫn giữ):**
```json
{
  "text_report": {
    "model_input": "Chúc mừng bạn đã trúng thưởng iPhone 16. Truy cập urltoken để nhận, phí ship 30k",
    "model_used": true, "skipped_reason": null,
    "flagged_excerpt": null, "windows": 1,
    "scam_probability": 0.91, "category": "other_scam",
    "risk_level": "dangerous", "risk_score": 0.86,
    "reasons": [ { "code": "TEXT_MODEL_SCAM", "message": "…", "weight": 0.77 }, { "code": "RULE_FEE_REQUEST", "…": "…" } ]
  },
  "image_reports": [
    {
      "index": 0,
      "ocr_text": "TUYỂN CTV ONLINE nạp 300k … tại ctv-viec-nhe[.]top",
      "model_input": "TUYỂN CTV ONLINE nạp 300k … tại urltoken",
      "text_scam_probability": 0.93,
      "ai_generated": { "probability": 0.86, "is_ai": true, "threshold": 0.711, "model_version": "clip-aigen-…" },
      "qr_payloads": [], "links": ["https://ctv-viec-nhe.top"], "skipped_reason": null,
      "risk_level": "dangerous", "risk_score": 0.9,
      "reasons": [ { "code": "IMAGE_OCR_SCAM", "…": "…" }, { "code": "IMAGE_AI_GENERATED", "…": "…" } ]
    }
  ],
  "link_report": [
    {
      "url": "http://shopee-quatang.xyz", "final_url": "http://shopee-quatang.xyz/", "domain": "shopee-quatang.xyz",
      "sources": [ { "kind": "message", "image_index": null } ],
      "risk_level": "dangerous", "risk_score": 0.88, "flags": ["TYPOSQUAT:shopee", "SUSPICIOUS_TLD"],
      "domain_age_days": 6, "reasons": [ { "code": "URL_TYPOSQUAT", "…": "…" } ],
      "verified": false
    }
  ],
  "ai_image_model_version": "clip-aigen-openai/clip-vit-base-patch16"
}
```

| Báo cáo | Nội dung | Ghi chú |
|---|---|---|
| `text_report` | Mô hình văn bản (viSoBERT) trên **nội dung tin nhắn** + luật trên tin nhắn | `null` khi request không có `text`. `model_input` là văn bản thật sự đưa vào mô hình: mọi link (kể cả viết né `abc[.]xyz`, `hxxp://`) thành `urltoken`; link của trang chính thức/phổ biến bị cắt hẳn. Không chạy mô hình thì `model_used=false`, `scam_probability=null` và `skipped_reason` nói lý do (tin chỉ có link, server chưa có mô hình). Link giả mạo **không** làm bỏ qua mô hình: link bị bóc thành `urltoken`, mô hình vẫn đọc phần chữ. **Từ v2.3:** văn bản nhiều dòng (mỗi dòng một tin) được chấm theo từng mảnh: từng tin và từng nhóm 3 tin liền nhau (`windows` = số mảnh, 1 = chấm cả đoạn). Có mảnh ≥ 0.5 thì `scam_probability` lấy mảnh cao nhất và `flagged_excerpt` là mảnh đó (đã thay link); không có thì lấy trung vị các mảnh và `flagged_excerpt=null`. Lý do: viSoBERT chỉ đọc 256 token và học trên từng tin, nên đoạn chat dài làm chìm tin lừa đảo (đo trên model v3: 38 tin + 1 tin lừa đảo ở cuối từ 0.04 lên 0.92) |
| `image_reports[]` | Mỗi ảnh: chữ đọc được (OCR) → mô hình văn bản (`text_scam_probability`), mô hình CLIP ảnh do AI tạo (`ai_generated`), mã QR, link trong ảnh | `index` = vị trí trong `images` của request. `ai_generated=null` khi server chưa có mô hình CLIP. Ảnh do AI tạo chỉ là **tín hiệu phụ** (`IMAGE_AI_GENERATED`, trọng số 0.1), một mình không đẩy lên Đáng ngờ. Có link giả mạo (trong tin hay trong ảnh) vẫn đọc chữ, chạy mô hình và CLIP như thường |
| `link_report[]` | Mỗi link (từ `href`, từ văn bản, từ QR và chữ trong ảnh), bỏ trùng | `sources` cho biết link nằm ở tin nhắn hay ảnh số mấy (một link có thể ở nhiều nơi). `reasons` gồm mọi lý do của link đó, kể cả tín hiệu yếu chưa đủ lên Đáng ngờ (vd `URL_SUSPICIOUS_TLD`, từ v2.3). `verified` (từ v2.3) = trang nằm trong danh sách tên miền tin cậy và quét không thấy gì lạ; `false` với `risk_level="safe"` nghĩa là **chưa xác minh**, extension hiển thị "Chưa xác minh" thay vì "An toàn" |

`risk_level`/`risk_score`/`reasons` ở cấp ngoài cùng vẫn là **kết luận chung** từ mọi tín hiệu (mục 8.8); mỗi báo cáo có mức rủi ro riêng của phần đó. Các trường cũ `text_analysis`, `image_analysis`, `url_analysis` giữ nguyên để không làm hỏng client cũ (vd `server/scripts/analyze_tester.py`).

**Giá trị `category`** (dùng chung cho model và luật):

| Mã | Ý nghĩa |
|---|---|
| `none` | Không phải lừa đảo |
| `impersonation_bank` | Giả danh ngân hàng / ví điện tử |
| `impersonation_authority` | Giả danh công an, toà án, thuế, BHXH, điện lực |
| `impersonation_delivery` | Giả danh shipper, sàn TMĐT |
| `fake_job` | Tuyển CTV, việc nhẹ lương cao, làm nhiệm vụ |
| `investment` | Đầu tư tài chính, tiền ảo, sàn ngoại hối |
| `prize_scam` | Trúng thưởng, quà tặng |
| `loan_scam` | Cho vay online, hỗ trợ vay |
| `borrow_money` | Mượn tiền (thường từ tài khoản bị chiếm đoạt) |
| `phishing_account` | Đòi OTP, mật khẩu, link đăng nhập giả, xác minh tài khoản |
| `romance` | Lừa tình cảm, gửi quà nước ngoài |
| `shopping` | Bán hàng không giao, yêu cầu cọc |
| `other_scam` | Lừa đảo khác |

**Mã `reasons.code` chuẩn:**
`TEXT_MODEL_SCAM`, `TEXT_MODEL_SUSPICIOUS`, `RULE_MONEY_REQUEST`, `RULE_FEE_REQUEST`, `RULE_URGENCY`, `RULE_OTP_REQUEST`, `RULE_IMPERSONATION`, `RULE_BORROW`, `RULE_LOGIN_BAIT`, `URL_BLACKLISTED`, `URL_SAFE_BROWSING`, `URL_HOMOGRAPH`, `URL_TYPOSQUAT`, `URL_BRAND_HINT`, `URL_PUNYCODE`, `URL_SHORTENER`, `URL_SUSPICIOUS_TLD`, `URL_IP_HOST`, `URL_NEW_DOMAIN`, `URL_APK_DOWNLOAD`, `URL_NO_HTTPS`, `URL_PHISHING_PATTERN`, `URL_INVALID`, `RULE_JOB_OFFER`, `RULE_PRIZE`, `RULE_INVESTMENT`, `IMAGE_OCR_SCAM`, `IMAGE_OCR_SUSPICIOUS`, `IMAGE_QR_LINK`, `IMAGE_BANK_TRANSFER`, `IMAGE_AI_GENERATED`.

### 7.2. `POST /v1/analyze/url` (P1, tiện cho test)
Request: `{ "urls": ["https://…"] }` → Response: `{ "results": [UrlAnalysis, …] }`.

### 7.3. `POST /v1/feedback`
```json
{
  "request_id": "6f1c2a9e-…",
  "user_label": "not_scam",
  "predicted_level": "dangerous",
  "content_hash": "sha256…",
  "text": null,
  "platform": "zalo"
}
```
- `user_label`: `scam` | `not_scam`.
- `text` chỉ có giá trị khi người dùng bật `feedbackIncludeText`.
- Response `204 No Content`. Server lưu vào file JSONL `feedback/YYYY-MM-DD.jsonl` (chỉ dữ liệu này, phục vụ huấn luyện lại).

### 7.4. `GET /health`
```json
{ "status": "ok", "model_loaded": true, "model_version": "phobert-scam-v1.0-int8", "ocr_loaded": true,
  "ai_image_loaded": true, "ai_image_model_version": "clip-aigen-openai/clip-vit-base-patch16", "uptime_s": 1234 }
```

### 7.5. Mã lỗi
| HTTP | `error.code` | Khi nào |
|---|---|---|
| 400 | `EMPTY_INPUT` | Không có text/links/images |
| 400 | `INVALID_IMAGE` | Ảnh không phải base64 hợp lệ hoặc không phải JPEG/PNG/WebP |
| 401 | `INVALID_API_KEY` | Thiếu hoặc sai `X-Api-Key` (khi server bật kiểm tra) |
| 413 | `PAYLOAD_TOO_LARGE` | Ảnh hoặc body quá lớn (> 8 MB) |
| 422 | `VALIDATION_ERROR` | Sai schema (FastAPI mặc định) |
| 429 | `RATE_LIMITED` | Vượt 300 request/phút/IP (client gửi mọi tin nên hạn mức cao hơn) |
| 500 | `INTERNAL_ERROR` | Lỗi không mong muốn |
| 503 | `MODEL_NOT_READY` | (Dự phòng, hiện không dùng.) Khi chưa có model văn bản, `/v1/analyze` vẫn trả 200 ở chế độ rules-only: `model_version = "rules-only"`, `text_analysis = null` |

Định dạng lỗi: `{ "error": { "code": "EMPTY_INPUT", "message": "…" } }`.

---

## 8. Đặc tả Server

### 8.1. Khởi động
1. Đọc cấu hình từ `.env` (mục 8.9).
2. Nạp model văn bản từ `server/models/` (ONNX + tokenizer, hoặc `baseline.joblib`; thứ tự theo `MODEL_BACKEND`). Model được tải trước bằng `scripts/pull_model.py` theo tag `HF_MODEL_REVISION`; chỉ tải lúc khởi động khi `HF_DOWNLOAD_ON_START=true`, và tải lỗi không chặn việc nạp file có sẵn. Đọc `manifest.json`, cảnh báo nếu lệch `preprocess_version`/`sklearn_version`. Nếu `HF_AUTO_UPDATE_MINUTES>0`, một tác vụ nền kiểm tra HF định kỳ và đổi sang model mới không cần khởi động lại (`model_updater.py`). Chi tiết: `document/model-sync.md`.
3. Nạp OCR: CRAFT + VietOCR (lazy load khi có request ảnh đầu tiên nếu RAM hạn chế — bật bằng `OCR_LAZY=true`).
4. Nạp danh sách `ten_mien_tin_nhiem.csv`, `blacklist_domains.txt`, `shorteners.txt`.
5. `GET /health` chỉ trả `model_loaded: true` khi bước 2 xong.

### 8.2. Pipeline `/v1/analyze`
```
input
 ├─ text ─► normalize (chống lách) ─┬► preprocess ─► text_classifier ─► p_text, category
 │                                  ├► rules (server) ──────────────► rule_hits
 │                                  └► link_extract ─┐
 ├─ links (href từ client) ──────────────────────────┴► gộp, bỏ trùng ─► url_checker (song song, timeout 3s/link) ─► url_results
 └─ images ─► decode ─┬► qr ─► payloads ─► (URL → url_checker)
                      ├► ocr ─► ocr_text ─► mask_links (urltoken) ─► text_classifier ─► p_image
                      │                  └► rules
                      └► CLIP (ai_image.onnx) ─► p_ai ─► IMAGE_AI_GENERATED (tín hiệu phụ)
                 ▼
            fusion ─► kết luận chung + text_report, image_reports[], link_report[] (mục 7.1)
```
- **Văn bản đưa vào mô hình** (`link_extract.mask_links`): dùng chung bộ tìm link với `extract_links`, nên mọi link có trong báo cáo link đều được che. Link lạ → `urltoken` (token lúc huấn luyện), link của trang chính thức/phổ biến → cắt hẳn. Chỉ phần link bị sửa, các chữ thường như "chấm" hay " . " giữa hai câu giữ nguyên.
- **CLIP nhận diện ảnh do AI tạo** (`ai_image.py`): file `MODEL_DIR/ai_image/ai_image.onnx` + `ai_image_meta.json` (ngưỡng) trong repo HF, tải cùng model văn bản; tiền xử lý giống hệt `training/scripts/ai_image_common.py::clip_preprocess` (có test so khớp). Chạy song song với OCR, ~100 ms/ảnh CPU, không cần PyTorch. Tự nạp lại khi file đổi trên đĩa.
- **Bóc link ra khỏi văn bản, không bỏ qua bước nào** (từ v2.2, thay cho cơ chế cũ "có link giả mạo thì bỏ qua model và OCR"). Mọi link trong tin nhắn và trong ảnh (QR, chữ OCR) được bóc ra: văn bản đưa vào mô hình thay link bằng `urltoken` (vd `truy cập ngay: https://abc-qua.xyz` → `truy cập ngay: urltoken`), còn link được kiểm tra tên miền ở `link_report`. viSoBERT, OCR và CLIP luôn chạy, song song với kiểm tra link. Có link `dangerous` thì **kết luận chung** là `dangerous` với `risk_score ≥ 0.95`, nhưng ba báo cáo vẫn đủ kết quả. Link của trang chính thức/phổ biến mà quét tĩnh không thấy gì lạ được cắt hẳn khỏi văn bản thay vì thành `urltoken` (trừ link rút gọn và trang dựng web miễn phí). Tin chỉ có link, không có chữ, thì không chạy model (`skipped_reason`).
- **Bước đầu tiên luôn là chuẩn hoá chống lách** (mục 8.3, bước 1–3). Luật, model và trích link đều chạy trên văn bản đã chuẩn hoá. Chữ OCR từ ảnh cũng đi qua bước này.
- Chạy URL checker và OCR **song song** (`asyncio.gather`, OCR chạy trong threadpool).
- Server có cache trong RAM theo hash nội dung (TTL 10 phút) để tin lặp lại trong nhóm chat không bị phân tích nhiều lần. Cache chỉ lưu hash → kết quả, không lưu nội dung.
- Tổng thời gian mục tiêu: ≤ 800 ms với text + link; ≤ 3 s với ảnh (CPU).

### 8.3. Tiền xử lý văn bản (`preprocess.py`) — `PREPROCESS_VERSION = "2"`
**Bước 1–3: chuẩn hoá chống lách** (hàm `normalize_text`, dùng cho luật, model, trích link và chữ OCR):
1. **Unicode NFKC**: đưa chữ full-width (`ＯＴＰ`), chữ trang trí (`𝐎𝐓𝐏`), số tròn (`①`) về chữ thường; ghép dấu tổ hợp về dạng dựng sẵn.
2. **Xoá ký tự vô hình**: `\u200B`–`\u200F`, `\u202A`–`\u202E`, `\u2060`–`\u2064`, `\uFEFF`, `\u00AD` (soft hyphen).
3. **Đổi chữ trông giống chữ Latin** (confusables) về chữ Latin: Cyrillic `а е о р с у х к м т н в і ј` và hoa tương ứng, Greek `α ο ρ τ ν κ ι` … (bảng `CONFUSABLES` trong `preprocess.py`). Từ trộn Latin với Cyrillic/Greek (`OТP`) luôn bị đổi. Từ gồm toàn chữ trông giống Latin (`ОТР`) chỉ bị đổi khi cả tin nhắn chủ yếu là chữ Latin, để văn bản tiếng Nga/Hy Lạp thật (`Привет, как дела?`) không bị phá.

**Bước 4–8: chuẩn bị cho model** (hàm `clean_text`):

4. Thay URL bằng token `urltoken`, số tiền bằng `moneytoken`, số điện thoại bằng `phonetoken`, số tài khoản (chuỗi 8–16 số) bằng `accounttoken` (thay số điện thoại **trước** số tài khoản; không dùng dấu `<>` để bộ tách từ không cắt vụn). Luật chạy trên văn bản đã chuẩn hoá ở bước 1–3, chưa che thực thể.
5. Chữ thường, gộp khoảng trắng, bỏ emoji lặp.
6. Chuẩn hoá teencode cơ bản theo từ điển (`ko/k/hok → không`, `dc/đc → được`, `ck → chuyển khoản`, `stk → số tài khoản`, `tk → tài khoản`, `ae → anh em`, `j → gì`...).
7. Nếu model là PhoBERT: tách từ bằng underthesea/pyvi (nối từ ghép bằng `_`). viSoBERT không cần tách từ.
8. **Tiền xử lý PHẢI giống hệt lúc huấn luyện.** Nhóm model import trực tiếp `server/app/services/preprocess.py`, không viết bản riêng. Đổi logic ở đây → tăng `PREPROCESS_VERSION` → huấn luyện lại.

**Ca kiểm thử bắt buộc** (`server/tests/test_evasion.py`): mỗi biến thể dưới đây phải cho **cùng kết quả luật và cùng đầu vào model** như bản gốc `OTP`:
`O\u200bT\u200bP` (ký tự vô hình) · `O\u200cT\u200cP` (zero-width non-joiner) · `O\u00adT\u00adP` (soft hyphen) · `ＯＴＰ` (full-width) · `𝐎𝐓𝐏` (chữ toán học) · `ОТР` (Cyrillic) · `OТP` (trộn Latin + Cyrillic).

### 8.4. Trích link từ văn bản (`link_extract.py`)
- Chạy trên văn bản sau NFKC + xoá ký tự vô hình, nhưng **không** đổi chữ trông giống Latin. Lý do: nếu đổi, `vietcombаnk.com` (giả mạo) sẽ thành `vietcombank.com` (thật) và bị coi là an toàn. Giữ nguyên chữ Cyrillic thì tên miền thành dạng `xn--...` và bị cờ `PUNYCODE`.
- Chỉ giữ ứng viên có hậu tố tên miền công khai hợp lệ (`tldextract`), nhờ vậy `1.5tr`, `10.000.000đ`, `file.txt` không bị nhận nhầm là link.
- Nhận tên miền có chữ Unicode (`\p{L}`), ví dụ `vietcombаnk.com` (chữ `а` Cyrillic) → chuyển sang dạng `xn--...` để URL checker gắn cờ `PUNYCODE`. **Không được** cắt thành tên miền khác (lỗi cũ ở client: `vietcombаnk.com` → `nk.com`).
- Nhận các kiểu viết né: `abc[.]xyz`, `abc(.)xyz`, `abc . xyz`, `abc dot xyz`, `hxxp://`.
- Bỏ qua email (`a@gmail.com`). Gộp với `links` từ client, bỏ trùng (coi `http://` và `https://` cùng địa chỉ là một), tối đa 10 link.
- Link tìm thấy trong chữ OCR của ảnh cũng được kiểm tra.

### 8.5. Text classifier (`text_classifier.py`)
- Đầu vào: chuỗi đã tiền xử lý, cắt `max_length=256` token.
- Đoạn chat dài (từ v2.3): `text_windows.py` tách theo dòng, chấm từng tin và từng nhóm 3 tin liền nhau (bước 2, ưu tiên tin mới nhất; tối đa 20 nhóm + 40 tin, khoảng 30 ms/mảnh trên CPU). Mảnh cao nhất ≥ 0.5 quyết định điểm văn bản, nếu không thì lấy trung vị (tránh việc lấy max của nhiều mảnh làm tăng báo nhầm). Văn bản ≤ 1 dòng chấm một lần như cũ.
- Đầu ra: `scam_probability` (softmax lớp nhị phân) và `category` + `category_confidence` (đầu phân loại đa lớp, nếu model có 2 đầu; nếu chỉ có 1 đầu nhị phân thì `category` lấy từ luật).
- Fallback: nếu ONNX lỗi → dùng baseline TF-IDF (`baseline.joblib`) và ghi `model_version` tương ứng. `MODEL_BACKEND=baseline` đảo thứ tự (baseline trước, ONNX dự phòng).
- File ONNX: `model.onnx` = INT8 (theo `export_onnx.py`), `model_fp32.onnx` = FP32 (`ONNX_PRECISION=fp32`). Đuôi `-int8`/`-fp32` của `model_version` lấy theo nội dung file ONNX thực sự được nạp (có phép lượng tử hoá hay không).

### 8.6. Luật phía server (`rules.py`)
Luật là **bộ nhận diện theo từ khoá duy nhất** của hệ thống (client không còn bộ lọc riêng). Luật chạy trên văn bản đã chuẩn hoá chống lách và bỏ dấu, mỗi luật sinh một `reason` có mã ở mục 7.1. Ví dụ:
- `RULE_OTP_REQUEST`: có (`otp` | `mã xác nhận` | `mã xác thực`) VÀ (`gửi` | `cung cấp` | `đọc`) → +0.35. Nếu câu **xin mã cho người viết** ("đọc giúp mình mã OTP", "gửi mã xác nhận cho anh") thì điểm tối thiểu là 0.75 (mục 8.8). Câu khuyến cáo ("không đọc mã OTP cho ai") không tính.
- `RULE_FEE_REQUEST`: (`phí` | `cọc` | `nạp`) VÀ (`nhận` | `rút` | `kích hoạt` | `quà`) → +0.25.
- `RULE_IMPERSONATION`: nhắc tên ngân hàng/cơ quan + (link không thuộc tên miền chính thức HOẶC yêu cầu tiền) → +0.25.
- `RULE_LOGIN_BAIT`: `đăng nhập` + (`bình chọn` | `nhận quà` | `trúng thưởng`…) + link không thuộc trang chính thức/phổ biến → +0.85.
- `RULE_BORROW`: mẫu mượn tiền + số tiền + (`gấp` | `tối trả` | `mai trả`) → +0.2.

### 8.7. URL checker (`url_checker.py`)
Với mỗi URL, tính các cờ:

| Cờ | Cách kiểm tra | Điểm cộng |
|---|---|---|
| `BLACKLISTED` | Tên miền có trong `blacklist_domains.txt` (nguồn: chongluadao.vn, PhishTank, danh sách nhóm tự thu thập) | 1.0 (đủ để `dangerous`) |
| `SAFE_BROWSING` | Google Safe Browsing v4 `threatMatches:find` trả về kết quả | 1.0 |
| `HOMOGRAPH:<brand>` | Dùng ký tự giống chữ Latin (Cyrillic, Greek, có dấu) để viết tên thương hiệu | 1.0 |
| `TYPOSQUAT:<brand>` | Tên miền chứa hoặc gần giống (sai 1 ký tự) tên thương hiệu trong `ten_mien_tin_nhiem.csv` nhưng **không** thuộc tên miền chính thức. Thương hiệu ở cột `thuong_hieu_yeu` phải kèm đuôi lạ, từ dụ hoặc số thay chữ | 0.7 |
| `BRAND_HINT:<brand>` | Có tên ở cột `thuong_hieu_yeu` nhưng không có dấu hiệu khác, ví dụ `airbnb.fr` | 0.35 |
| `PUNYCODE` | Host chứa `xn--` | 0.4 |
| `IP_HOST` | Host là địa chỉ IP công khai | 0.4 |
| `SHORTENER` | Thuộc `shorteners.txt` (bit.ly, tinyurl.com, cutt.ly, shorturl.at, t.ly…) → **mở theo redirect** (HEAD/GET, tối đa 5 bước, timeout 3s, không chạy JS) rồi kiểm tra URL cuối | 0.1 + kết quả URL cuối |
| `SUSPICIOUS_TLD` | TLD ∈ {xyz, top, click, icu, vip, cc, tk, ml, ga, cf, gq, buzz, shop, online, site, live, rest, fun, monster, cfd, lat, sbs, cyou, bond} | 0.15 |
| `NEW_DOMAIN` | WHOIS: tuổi tên miền < 30 ngày (cache kết quả 24h; bỏ qua nếu WHOIS lỗi) | 0.25 |
| `APK_DOWNLOAD` | Đường dẫn kết thúc `.apk` / `.exe` / `.scr` | 0.5 |
| `NO_HTTPS` | Scheme `http` | 0.05 |
| `MANY_SUBDOMAINS` | ≥ 4 cấp subdomain hoặc chứa từ khoá `login`, `verify`, `secure`, `update`, `xac-minh`, `dang-nhap` | 0.15 |
| `OPEN_PLATFORM` | Trang chính thức nhưng ai cũng đăng bài được (`t.me`, `facebook.com`, `google.com`…) | 0, chỉ xét thêm `BLACKLISTED` và `APK_DOWNLOAD` |
| `WHITELISTED` | Tên miền chính thức trong `ten_mien_tin_nhiem.csv` hoặc đuôi `.gov.vn` | đặt điểm = 0, bỏ qua các cờ khác trừ `BLACKLISTED`/`SAFE_BROWSING` |

`url_score = min(1.0, tổng điểm)`. Mức: `< 0.3 safe`, `0.3–0.6 suspicious`, `≥ 0.6 dangerous`.

**An toàn khi mở link rút gọn:** chỉ request tới host công khai (chặn IP private/localhost để tránh SSRF), không gửi cookie, User-Agent trung tính, giới hạn kích thước phản hồi 1 MB.

`ten_mien_tin_nhiem.csv`: cách dùng từng cột ghi ở `document/link_filter.md` mục 2.

### 8.8. Tổng hợp điểm (`fusion.py`)
```
p_text   = scam_probability của text (0 nếu không có text)
p_image  = max scam_probability trên các ảnh (0 nếu không có)
p_url    = max url_score
p_rules  = min(1.0, tổng điểm luật)

risk_score = 1 - (1 - 0.85*p_text) * (1 - 0.7*p_image) * (1 - 0.85*p_url) * (1 - 0.5*p_rules)
```
- Quy tắc ghi đè: có link mức `dangerous` → `risk_score = max(risk_score, 0.95)`.
- Tin xin mã OTP cho người viết (`RULE_OTP_REQUEST`, mục 8.6) → `risk_score = max(risk_score, 0.75)`, vì câu chữ thường thân mật nên model chấm thấp. Không áp dụng ở chế độ rules-only.
- Ngưỡng mức: `< 0.40 safe`, `0.40–0.74 suspicious`, `≥ 0.75 dangerous`. **Các ngưỡng/trọng số phải được tinh chỉnh lại trên tập validation** và ghi lại trong `MODEL_CARD.md`.
- `category`: ưu tiên category của text model nếu `category_confidence ≥ 0.5`; nếu không, lấy theo luật mạnh nhất; nếu chỉ có link xấu → `phishing_account`.
- `reasons`: sắp xếp theo `weight` giảm dần, tối đa 5. `advice` chọn theo `category`.
- **Chế độ rules-only** (server chưa có model văn bản): `p_text = 0`, trọng số luật tăng từ 0.5 lên **1.0**, ngưỡng `suspicious` hạ xuống **0.30**. Luật một mình chỉ đẩy tới mức `suspicious`; `dangerous` vẫn cần link xấu (hoặc model). Kiểm chứng bằng `server/tests/test_rules_only.py` trên 10 tin demo.

### 8.9. Cấu hình (`.env.example`)
```
APP_ENV=dev
HF_MODEL_REPO=morex3/scamshield-vi-model
HF_MODEL_REVISION=        # tag, vd v3
HF_TOKEN=
HF_DOWNLOAD_ON_START=false
HF_AUTO_UPDATE_MINUTES=10    # 0 = tắt tự cập nhật
MODEL_DIR=./models
BASELINE_PATH=./models/baseline.joblib
MODEL_BACKEND=auto        # auto | onnx | baseline | ensemble
ONNX_PRECISION=int8       # int8 | fp32
MAX_SEQ_LEN=256
OCR_ENABLED=true
OCR_LAZY=true
OCR_MIN_CONFIDENCE=0.5
OCR_TIMEOUT_S=8
OCR_MODEL_DIR=./models/vietocr
OCR_CANVAS_SIZE=720
GSB_API_KEY=
WHOIS_ENABLED=true
RATE_LIMIT=300/minute
CLIENT_API_KEYS=dev-key-123
CORS_ALLOW_ORIGINS=chrome-extension://<EXTENSION_ID>
LOG_LEVEL=INFO
FEEDBACK_DIR=./feedback
```

### 8.10. Logging
- Log JSON: `request_id`, `platform`, `has_text`, `n_links`, `n_images`, `risk_level`, `risk_score`, `processing_ms`, `model_version`.
- **TUYỆT ĐỐI không log** `text`, `ocr_text`, nội dung ảnh, URL đầy đủ (chỉ log domain).

### 8.11. CORS & bảo mật
- CORS chỉ cho phép origin `chrome-extension://<EXTENSION_ID>` (và `http://localhost:*` khi `APP_ENV=dev`).
- Kiểm tra `X-Api-Key` (P1). Rate limit theo IP (slowapi).
- Giới hạn body 8 MB. Kiểm tra ảnh thực sự là JPEG/PNG/WebP bằng Pillow trước khi xử lý.

### 8.12. Docker
```dockerfile
FROM python:3.11-slim
RUN apt-get update && apt-get install -y --no-install-recommends libzbar0 libgl1 libglib2.0-0 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
COPY scripts ./scripts
COPY models ./models                    # model tải sẵn bằng scripts/pull_model.py (.dockerignore bỏ model_fp32.onnx)
ARG HF_MODEL_REPO=""
ARG HF_MODEL_REVISION=""
RUN if [ -n "$HF_MODEL_REPO" ]; then python scripts/pull_model.py --repo "$HF_MODEL_REPO" --revision "$HF_MODEL_REVISION" --no-check; fi
ENV PORT=7860
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT}"]
```
(Rút gọn; bản đầy đủ có thêm OCR trong `server/Dockerfile`. Hugging Face Spaces dùng cổng 7860; Render dùng biến `PORT`.)

---

## 9. Đặc tả Mô hình AI

### 9.1. Bài toán
- **Nhiệm vụ chính (P0):** phân loại nhị phân `scam` (1) / `normal` (0).
- **Nhiệm vụ phụ (P1):** phân loại đa lớp `category` (13 lớp ở mục 7.1).
- Đầu vào: một tin nhắn (hoặc văn bản OCR từ ảnh), tiếng Việt, có thể không dấu / teencode.

### 9.2. Dữ liệu
**Nguồn thu thập (ghi rõ nguồn của từng mẫu vào cột `source`):**
1. Bài chia sẻ ảnh chụp/tin nhắn lừa đảo trong các nhóm cảnh báo lừa đảo trên mạng xã hội, các bài báo cảnh báo của cơ quan chức năng → gõ lại hoặc OCR.
2. Trang cảnh báo của ngân hàng, Bộ Công an, chongluadao.vn (các mẫu tin minh hoạ).
3. Tin nhắn **bình thường**: hội thoại đời thường, tin nhóm học tập, tin quảng cáo hợp pháp, **tin thông báo thật của ngân hàng** (biến động số dư), tin nhờ chuyển khoản giữa người quen thật — đây là các mẫu "khó", rất quan trọng để giảm báo nhầm.
4. Dataset công khai tiếng Việt (nếu tìm được: SMS spam tiếng Việt, dataset hội thoại) — kiểm tra license.
5. **Sinh dữ liệu bằng LLM** (`augment_llm.py`): từ mẫu thật, yêu cầu sinh biến thể (đổi thương hiệu, số tiền, viết không dấu, teencode). Đánh dấu `source=synthetic`. Tỉ lệ synthetic ≤ 40% tập train; **tập test chỉ dùng dữ liệu thật.**

**Quy mô mục tiêu:** ≥ 3.000 mẫu (P0), ≥ 8.000 mẫu (P1); tỉ lệ scam:normal khoảng 1:1.5.

**Ẩn danh hoá:** thay tên người thật, số điện thoại, số tài khoản thật bằng giá trị giả trước khi đưa vào repo.

### 9.3. Định dạng dữ liệu (`training/data/processed/*.csv`)
| Cột | Kiểu | Mô tả |
|---|---|---|
| `id` | string | Duy nhất |
| `text` | string | Nội dung tin nhắn gốc (đã ẩn danh) |
| `label` | int | 1 = scam, 0 = normal |
| `category` | string | Một mã ở mục 7.1 (`none` nếu label=0) |
| `source` | string | `community`, `news`, `bank_warning`, `public_dataset`, `synthetic`, `team_written`, `feedback` |
| `platform` | string | `zalo`, `messenger`, `telegram`, `discord`, `sms`, `unknown` |
| `has_link` | int | 0/1 |
| `is_hard_negative` | int | 1 nếu là tin bình thường dễ nhầm |
| `annotator` | string | Người gán nhãn |
| `group_id` | string | ID mẫu gốc; các biến thể synthetic của cùng mẫu dùng chung để không bị chia vào nhiều tập |
| `train_only` | int | `1`: được học nhưng không bao giờ vào val/test (nhãn nháp, nghi máy sinh, synthetic); mặc định `0` |

### 9.4. Hướng dẫn gán nhãn (tóm tắt — chi tiết trong `LABELING_GUIDE.md`)
- `scam = 1` khi tin có **ý đồ** chiếm đoạt tiền/tài khoản/thông tin: yêu cầu chuyển tiền cho mục đích không rõ ràng, đòi OTP/mật khẩu, link đăng nhập giả, hứa lợi nhuận phi lý, giả danh tổ chức.
- Tin quảng cáo hợp pháp, spam bán hàng nhưng không lừa đảo → `0` (có thể gắn `is_hard_negative=1`).
- Không chắc chắn → đánh dấu để 2 người cùng xem; mục tiêu độ đồng thuận Cohen's kappa ≥ 0.8 trên 200 mẫu chung.

### 9.5. Chia tập
- Train / Val / Test = 70 / 15 / 15, **stratify theo `label` và `category`**.
- Gom các biến thể synthetic của cùng một mẫu gốc vào cùng một tập (tránh rò rỉ).
- Cố định `random_state=42`.

### 9.6. Baseline (P0 — làm trong ngày đầu)
- `TfidfVectorizer(analyzer="char_wb", ngram_range=(2,5), min_df=2)` kết hợp word n-gram (1,2).
- `LogisticRegression(class_weight="balanced", max_iter=2000)`.
- Xuất `baseline.joblib` để server dùng làm fallback.

### 9.7. Model chính (P1)
- Backbone: `vinai/phobert-base` (cần tách từ) **hoặc** `uitnlp/visobert` (hợp văn bản mạng xã hội) — thử cả hai, chọn theo F1 trên val.
- Kiến trúc: encoder + 2 đầu: `head_binary` (2 lớp), `head_category` (13 lớp). Loss = CE_binary + 0.5 × CE_category. Nếu thiếu thời gian: chỉ đầu nhị phân.
- Siêu tham số khởi đầu:
  ```
  max_length=256, batch_size=32, lr=2e-5, epochs=4–6, warmup_ratio=0.1,
  weight_decay=0.01, fp16=True, early_stopping theo val F1 (patience=2)
  ```
- Xử lý mất cân bằng: class weights hoặc oversampling lớp ít.

### 9.8. Đánh giá
- Chỉ số chính: **F1 lớp scam**, Precision, Recall, ROC-AUC; Macro-F1 cho `category`.
- Báo cáo thêm: confusion matrix; F1 riêng trên tập **hard negatives**; F1 trên tin **không dấu** (tạo bằng cách bỏ dấu tập test).
- Mục tiêu: F1 ≥ 0.85, Precision ≥ 0.85 (tránh báo nhầm làm người dùng khó chịu), Recall ≥ 0.85.
- Phân tích lỗi: liệt kê 30 mẫu sai nhiều nhất vào `MODEL_CARD.md`.

### 9.9. Xuất model
1. `optimum-cli export onnx --model <checkpoint> --task text-classification onnx/`
2. Lượng tử hoá động INT8 (`onnxruntime.quantization.quantize_dynamic`).
3. Kiểm tra: kết quả ONNX vs PyTorch chênh lệch xác suất < 0.02 trên 100 mẫu.
4. Đẩy lên Hugging Face Hub bằng `training/scripts/publish_model.py`: một commit gồm `manifest.json`, `model.onnx` (INT8), `model_fp32.onnx`, tokenizer, `config.json`, `labels.json`, `preprocess_config.json`, `baseline.joblib`, metrics của đúng bản đó; sau đó gắn tag `v<n>`. Server ghim tag này. Chi tiết: `document/model-sync.md`.
5. Đặt tên phiên bản trong manifest **không kèm** đuôi độ chính xác: `visobert-scam-v<major>[.<minor>]`; server tự thêm `-int8`/`-fp32`.
6. Baseline lưu bằng scikit-learn đúng bản server ghim (`server/requirements.txt`, hiện 1.8.x).

### 9.10. `MODEL_CARD.md` phải có
Dữ liệu (số mẫu, nguồn, tỉ lệ), tiền xử lý, siêu tham số, kết quả test, ngưỡng đã chọn, hạn chế đã biết (vd. kém với tin rất ngắn, tiếng Anh), ngày huấn luyện, người thực hiện.

### 9.11. Vòng cải tiến (P2)
Dữ liệu `feedback/*.jsonl` → gán nhãn lại → thêm vào train → huấn luyện lại → tăng phiên bản minor.

---

## 10. Quyền riêng tư & bảo mật

| Nguyên tắc | Cách thực hiện |
|---|---|
| Đồng ý trước | Màn hình đồng ý khi cài; chưa đồng ý thì không quét |
| Tối thiểu hoá | Gửi nội dung **mọi tin nhắn đến** (cần để server chống lách), nhưng **không** gửi tên, avatar, ID người gửi, ID hội thoại; không gửi tin của chính người dùng |
| Không lưu trữ | Server xử lý trong bộ nhớ, không ghi nội dung vào log/DB; cache server chỉ lưu hash → kết quả, TTL 10 phút |
| Mã hoá đường truyền | Bắt buộc HTTPS ở production |
| Kiểm soát của người dùng | Bật/tắt toàn cục, từng nền tảng, gửi kèm ảnh; phản hồi mặc định không kèm nội dung |
| Đánh đổi đã chấp nhận | Gửi mọi tin thay vì chỉ tin đáng ngờ để kẻ lừa đảo không lách được bộ lọc ở client. Bù lại bằng: đồng ý rõ ràng, không lưu, HTTPS, không gửi định danh (ADR 004) |
| Quyền extension tối thiểu | Chỉ `storage` + host permissions cần thiết |
| Chống lạm dụng server | API key, rate limit, giới hạn kích thước, chống SSRF khi mở link |
| Minh bạch | Trang "Chính sách quyền riêng tư" ngắn trong Options và README |

---

## 11. Yêu cầu phi chức năng

| Mã | Yêu cầu | Chỉ tiêu |
|---|---|---|
| NFR-1 | Độ trễ text + link | p95 ≤ 1.5 s (tính từ lúc tin hiện đến lúc hiện badge) |
| NFR-2 | Độ trễ có ảnh | p95 ≤ 5 s |
| NFR-3 | Hiệu năng trang | Extension không làm trang chat giật; CPU content script < 5% khi không có tin mới; tối đa 3 request song song |
| NFR-9 | Chịu tải | Server xử lý ≥ 5 tin/giây với văn bản (không ảnh) trên 2 vCPU, vì client gửi mọi tin |
| NFR-4 | Bộ nhớ server | ≤ 2 GB RAM (vừa gói miễn phí); model INT8 ≤ 200 MB |
| NFR-5 | Sẵn sàng | Server lỗi không làm hỏng trang chat |
| NFR-6 | Khả năng bảo trì | Selector mỗi nền tảng nằm trong 1 file, có fixture + test |
| NFR-7 | Ngôn ngữ | Toàn bộ UI tiếng Việt, câu ngắn, dễ hiểu với người lớn tuổi |
| NFR-8 | Khả năng tiếp cận | Badge có `aria-label`, màu đủ tương phản, không chỉ dựa vào màu (có biểu tượng + chữ) |

---

## 12. Kiểm thử

### 12.1. Extension
- Unit test (Vitest + jsdom) cho: từng adapter (dựa trên fixture HTML), điều kiện gửi (mục 6.6), lấy `href` (bao gồm giải mã `l.facebook.com`), hash, cache.
- Test thủ công theo checklist cho từng nền tảng: tin văn bản, tin có link, tin có ảnh, tin của chính mình (không được quét), đổi cuộc trò chuyện, cuộn lên tải tin cũ, server tắt.

### 12.2. Server
- `pytest` cho: `preprocess`, `rules`, `url_checker` (mock mạng & WHOIS), `fusion`, các endpoint (TestClient), lỗi 400/413/429.
- Bộ **golden test** `server/tests/golden.jsonl`: ≥ 50 tin mẫu với mức rủi ro mong đợi; CI báo lỗi nếu độ chính xác trên bộ này giảm.

### 12.3. Model
- Notebook đánh giá in đủ chỉ số mục 9.8; lưu `metrics.json` cạnh model.

### 12.4. End-to-end
- Tạo tài khoản/nhóm thử trên Discord và Instagram, gửi các tin trong `demo/sample_messages.json`, xác nhận badge đúng mức.

---

## 13. Triển khai & môi trường

| Môi trường | Extension | Server |
|---|---|---|
| Dev | `npm run dev` (WXT tự mở Chrome có nạp extension) | `uvicorn app.main:app --reload --port 8000` |
| Demo/Prod | Build `npm run build`, zip `.output/` (Load unpacked khi demo; Chrome Web Store là P2) | Docker trên Hugging Face Spaces / Render, HTTPS |

**Lệnh nhanh:**
```bash
# Extension
cd extension && npm install && npm run dev

# Server — một lệnh (từ thư mục gốc repo): run/run_server.sh   (Windows: run\run_server.bat)
# hoặc từng bước:
cd server && python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt && cp .env.example .env
python scripts/pull_model.py      # tải model theo HF_MODEL_REPO/HF_MODEL_REVISION vào ./models
uvicorn app.main:app --reload --port 8000
# Swagger: http://localhost:8000/docs

# Docker
docker build -t scamshield-server ./server
docker run -p 8000:7860 --env-file server/.env scamshield-server
```

> Lưu ý: gói miễn phí của Render có thể "ngủ" khi không có request → gọi `/health` vài phút trước khi demo.

---

## 14. Kế hoạch & phân công

### 14.1. Vai trò gợi ý
| Vai trò | Phụ trách |
|---|---|
| **FE-Ext** (1–2 người) | Extension: adapters, observer, UI badge, popup/options |
| **BE** (1 người) | Server FastAPI, URL checker, OCR/QR, deploy |
| **ML** (1–2 người) | Thu thập & gán nhãn dữ liệu, baseline, fine-tune, xuất ONNX |
| **PM/Demo** (có thể kiêm) | Tài liệu, kịch bản demo, slide, kiểm thử tổng |

### 14.2. Mốc công việc
| Mốc | Nội dung | Tiêu chí hoàn thành |
|---|---|---|
| **M0** | Khởi tạo repo, thống nhất tài liệu này, schema API | Repo có khung thư mục, `types.ts` + `schemas.py` khớp mục 7 |
| **M1 (P0)** | Luồng end-to-end tối thiểu: adapter Discord + Telegram, server với baseline TF-IDF + luật + URL checker (blacklist, typosquat, TLD) | Gửi tin lừa đảo trên Discord → hiện badge đỏ có lý do |
| **M2 (P0)** | Dữ liệu ≥ 3.000 mẫu; baseline F1 báo cáo; deploy server HTTPS | `/health` OK trên domain public |
| **M3 (P1)** | Fine-tune PhoBERT/viSoBERT → ONNX INT8; tích hợp server; Safe Browsing + WHOIS + mở link rút gọn | F1 ≥ 0.85 trên test |
| **M4 (P1)** | OCR + QR cho ảnh; adapter Zalo | Ảnh chụp tin lừa đảo / ảnh QR link độc → cảnh báo |
| **M5 (P1)** | Adapter Messenger; popup/options; màn đồng ý quyền riêng tư; nút "Báo sai" | Đủ 4 nền tảng |
| **M6** | Ổn định, kiểm thử, kịch bản demo, slide | Chạy demo trọn vẹn 3 lần liên tiếp không lỗi |
| **P2** | Lọc cục bộ bằng model nhỏ trong trình duyệt, huấn luyện lại từ feedback, Chrome Web Store | — |

### 14.3. Backlog chi tiết (dùng để tạo GitHub Issues)
**Extension**
- [ ] EXT-01 Khởi tạo dự án WXT + TS + React + Tailwind (P0)
- [ ] EXT-02 `shared/types.ts` theo mục 6.2 & 7 (P0)
- [ ] EXT-03 Observer + chọn adapter theo hostname + xử lý SPA đổi trang (P0)
- [ ] EXT-04 Adapter Discord + fixture + test (P0)
- [ ] EXT-05 Adapter Instagram Direct (thay Telegram từ v2.4): đối chiếu DOM thật + fixture (P0)
- [ ] EXT-06 Điều kiện gửi không dựa trên nội dung (mục 6.6); **xoá** bộ lọc từ khoá cũ (P0)
- [ ] EXT-07 Lấy `href` của thẻ `<a>` + giải mã link bọc (P0)
- [ ] EXT-08 Service worker: gọi API, timeout, retry, cache (P0)
- [ ] EXT-09 Badge + popover Shadow DOM (P0)
- [ ] EXT-10 Chặn click link nguy hiểm (P1)
- [ ] EXT-11 Trích xuất ảnh → base64 (P1)
- [ ] EXT-12 Adapter Zalo (P1)
- [ ] EXT-13 Adapter Messenger (P1)
- [ ] EXT-14 Popup + Options + màn đồng ý (P1)
- [ ] EXT-15 Nút "Báo sai" (P1)

**Server**
- [ ] BE-01 Khung FastAPI, config, `/health`, schemas (P0)
- [ ] BE-02 `preprocess.py` dùng chung với training (P0)
- [ ] BE-03 Nạp baseline joblib + endpoint `/v1/analyze` (text) (P0)
- [ ] BE-04 `rules.py` (P0)
- [ ] BE-05 `url_checker.py`: blacklist, whitelist, typosquat, TLD, punycode, IP, APK (P0)
- [ ] BE-06 `fusion.py` + reasons + advice (P0)
- [ ] BE-07 Dockerfile + deploy HTTPS (P0)
- [ ] BE-08 ONNX classifier + tải từ HF Hub (P1)
- [ ] BE-09 Safe Browsing, WHOIS, mở link rút gọn an toàn (P1)
- [ ] BE-10 OCR + QR (P1)
- [ ] BE-11 Rate limit, API key, CORS, logging không chứa nội dung (P1)
- [ ] BE-12 `/v1/feedback` (P1)
- [ ] BE-13 Chuẩn hoá chống lách trong `preprocess.py` + `test_evasion.py`; tăng `PREPROCESS_VERSION` lên 2 và báo nhóm model (P0)
- [ ] BE-14 `link_extract.py`: trích link từ văn bản, hỗ trợ tên miền Unicode và kiểu viết né (P0)
- [ ] BE-15 Cache kết quả theo hash ở server (TTL 10 phút), nâng rate limit lên 300/phút (P1)

**ML**
- [ ] ML-01 `LABELING_GUIDE.md` + template CSV (P0)
- [ ] ML-02 Thu thập ≥ 1.500 mẫu scam thật + ≥ 1.500 mẫu normal (gồm hard negatives) (P0)
- [ ] ML-03 EDA + chia tập (P0)
- [ ] ML-04 Baseline TF-IDF + xuất joblib (P0)
- [ ] ML-05 Sinh dữ liệu synthetic có kiểm duyệt (P1)
- [ ] ML-06 Fine-tune PhoBERT & viSoBERT, so sánh (P1)
- [ ] ML-07 Xuất ONNX INT8 + kiểm tra sai lệch + đẩy HF Hub (P1)
- [ ] ML-08 `MODEL_CARD.md` + tinh chỉnh ngưỡng fusion cùng BE (P1)

---

## 15. Quy ước làm việc

### 15.1. Git
- Nhánh: `main` (luôn chạy được), `feat/<mã-issue>-<mô-tả>`, `fix/...`.
- Commit theo Conventional Commits: `feat(ext): add discord adapter`, `fix(server): handle empty text`.
- Mọi thay đổi vào `main` qua Pull Request, ít nhất 1 người review. Đổi hợp đồng API → phải cập nhật mục 7 trong cùng PR.
- `.gitignore`: `node_modules`, `dist`, `.venv`, `.env`, `server/models/*.onnx`, `training/data/raw/` (nếu chứa dữ liệu nhạy cảm), `feedback/`.

### 15.2. Code
- **TypeScript:** strict mode, ESLint + Prettier, không dùng `any` nếu tránh được; mọi log có tiền tố `[ScamShield]`.
- **Python:** 3.11, type hints đầy đủ, `ruff` + `black`, Pydantic cho mọi dữ liệu vào/ra.
- Tên trường JSON: `snake_case` (cả phía TS khi gửi/nhận API).
- Không hard-code URL server, API key; đọc từ cấu hình.

### 15.3. Định nghĩa "Hoàn thành" (Definition of Done)
Code chạy được, có test cho logic chính, đã review, cập nhật tài liệu nếu thay đổi hành vi/hợp đồng, không log nội dung tin nhắn.

---

## 16. Kịch bản demo (gợi ý 5 phút)

1. **Mở đầu (30s):** số liệu/thực trạng lừa đảo qua tin nhắn, vấn đề người dùng không nhận ra.
2. **Discord (60s):** nhận tin "tuyển CTV làm nhiệm vụ, nạp 200k nhận hoa hồng 30%" → badge đỏ, bấm xem lý do và lời khuyên.
3. **Instagram (60s):** tin giả danh ngân hàng kèm link `vietcornbank-xacminh.top` → cảnh báo link nhái, bấm link bị chặn bởi hộp xác nhận.
4. **Zalo (60s):** ảnh chụp "lệnh triệu tập" giả kèm QR → OCR + QR → cảnh báo nguy hiểm.
5. **Đối chứng (30s):** tin bình thường "chiều nay đi ăn không?" và tin biến động số dư thật → không cảnh báo (chứng minh ít báo nhầm).
6. **Kỹ thuật & quyền riêng tư (60s):** sơ đồ kiến trúc "client mỏng, server quyết định", F1 của model, **demo chống lách** (gửi `O​T​P` có ký tự vô hình hoặc `ОТР` Cyrillic → vẫn bị bắt), giải thích vì sao gửi mọi tin và cam kết không lưu dữ liệu.

Chuẩn bị sẵn: tài khoản thử trên mỗi nền tảng, `demo/sample_messages.json`, video quay dự phòng nếu mạng lỗi, gọi `/health` trước giờ demo.

---

## 17. Rủi ro & câu hỏi mở

### 17.1. Rủi ro
| Rủi ro | Mức | Giảm thiểu |
|---|---|---|
| Thiếu dữ liệu tiếng Việt chất lượng | Cao | Bắt đầu thu thập ngay ngày 1; dùng synthetic có kiểm duyệt; baseline trước |
| DOM Zalo/Messenger thay đổi, selector vỡ | Cao | Làm Discord trước; gom selector một chỗ; fixture + test; có video dự phòng |
| Báo nhầm nhiều (false positive) | Trung bình | Hard negatives trong dữ liệu; ưu tiên Precision; ngưỡng tinh chỉnh trên val |
| Server miễn phí chậm/ngủ | Trung bình | ONNX INT8, OCR lazy load, gọi `/health` trước demo, chạy server local dự phòng |
| OCR tiếng Việt chậm trên CPU | Trung bình | Resize ảnh, giới hạn 3 ảnh, OCR lazy load, cache theo hash |
| Server quá tải vì client gửi mọi tin | Trung bình | Cache theo hash ở cả client và server, hàng đợi 3 request ở client, rate limit 300/phút, chỉ nạp tối đa 10 tin đến gần nhất |
| Kẻ lừa đảo lách luật bằng ký tự đặc biệt | Trung bình | Chuẩn hoá chống lách ở server (mục 8.3) + `test_evasion.py`; bổ sung bảng confusables khi gặp ca mới |
| Ảnh bị chặn CORS khi chuyển base64 | Trung bình | Fetch qua service worker với host permission CDN; nếu không được thì bỏ qua ảnh |
| Vấn đề pháp lý/quyền riêng tư | Trung bình → Cao (vì gửi mọi tin) | Màn đồng ý nói rõ mọi tin được gửi, không lưu trữ, không gửi định danh, HTTPS bắt buộc |
| Điều khoản sử dụng của nền tảng về việc đọc DOM | Thấp–TB | Chỉ đọc, không tự động thao tác, không thu thập hàng loạt |

### 17.2. Câu hỏi mở (kèm phương án mặc định)
| # | Câu hỏi | Mặc định nếu chưa quyết |
|---|---|---|
| Q1 | Tên chính thức của sản phẩm? | `ScamShield` |
| Q2 | PhoBERT hay viSoBERT? | Thử cả hai, chọn theo F1 val; nếu thiếu thời gian dùng viSoBERT (không cần tách từ) |
| Q3 | Nơi deploy server? | Hugging Face Spaces (Docker) |
| Q4 | Có dùng LLM API làm "trọng tài" cho ca khó (điểm 0.4–0.75)? | Không (P2), vì chi phí, độ trễ và quyền riêng tư |
| Q5 | Có đầu phân loại `category` không? | Có nếu kịp M3; nếu không, `category` lấy từ luật |
| Q6 | Có lưu feedback kèm văn bản? | Chỉ khi người dùng bật tùy chọn |
| Q7 | Số thành viên và phân vai cụ thể? | Theo bảng 14.1, cập nhật tên khi chốt |

---

## 18. Nhật ký thay đổi
| Ngày | Phiên bản | Người sửa | Nội dung |
|---|---|---|---|
| 13/12/2026 | 2.4.2 | Codex | Extension nâng giới hạn văn bản lên 1.000 ký tự cho cả lần kiểm tra. Giữ nguyên 10 tin đến, 3 ảnh và hợp đồng API. |
| 13/12/2026 | 2.4.1 | Codex | Extension giới hạn 10 tin đến, 300 ký tự cuối và 3 ảnh mỗi lần kiểm tra. Giữ nguyên hợp đồng API. |
| 12/12/2026 | 2.4 | Claude (cho A) | **Thay Telegram bằng Instagram.** API mục 7.1: giá trị `platform` là `zalo`, `messenger`, `instagram`, `discord`, `unknown` (bỏ `telegram`; gửi `telegram` nhận 422). Extension: adapter Instagram Direct (đọc theo `data-pagelet` và `role`), quyền `www.instagram.com` + `*.cdninstagram.com`, xoá adapter/test Telegram; cấu hình cũ có `telegram` được tự bỏ, Instagram bật mặc định. Danh sách tên miền (`ten_mien_tin_nhiem.csv`, `brand_domains.json`) vẫn giữ Telegram vì link Telegram vẫn xuất hiện trong tin lừa đảo. |
| 12/12/2026 | 2.3 | Claude (cho A) | API mục 7.1: `text_report` thêm `flagged_excerpt`, `windows`; `link_report[]` thêm `verified`, `reasons` gồm cả tín hiệu yếu. Server chấm đoạn chat dài theo từng tin và từng nhóm 3 tin (`server/app/services/text_windows.py`), tối đa 20 nhóm + 40 tin mới nhất. Extension hiện "Đoạn đáng chú ý nhất" và nhãn "Chưa xác minh" cho link lạ; cache không lưu `flagged_excerpt`. |
| 12/12/2026 | 2.2 | Claude (cho A) | API mục 7.1: thêm 3 báo cáo `text_report`, `image_reports`, `link_report` (trường cũ giữ nguyên), `ai_image_model_version`; `/health` thêm `ai_image_loaded`. Server: link → `urltoken` trước mô hình (cả link viết né), CLIP nhận diện ảnh do AI tạo, nguồn gốc link. Extension: hiển thị 3 báo cáo, chờ lâu hơn khi có ảnh (8 s + 12 s/ảnh, không thử lại khi hết giờ), cache không lưu nội dung. `run_server --ocr`. Bỏ cơ chế "link giả mạo thì bỏ qua model/OCR": link luôn được bóc ra thành `urltoken`, mô hình và OCR luôn chạy. |
| 12/12/2026 | 2.1 | Claude (cho A) | Đồng bộ model qua HF Hub (`document/model-sync.md`): tách tải/nạp model, ghim tag `HF_MODEL_REVISION`, `manifest.json`, `MODEL_BACKEND`, `ONNX_PRECISION`, `scripts/pull_model.py`, `training/scripts/publish_model.py`, Docker copy model, scikit-learn 1.8. API mục 7 giữ nguyên. |
| 12/12/2026 | 2.0.1 | Codex | Đồng bộ Side Panel và cache phiên. Bảo vệ mặc định tắt. Cấu hình còn trường `mode` cần đồng ý lại. API mục 7 giữ nguyên. |
| 12/12/2026 | 1.0 | — | Khởi tạo bản đặc tả đầy đủ |
| 12/12/2026 | 2.0 | — | **Đổi kiến trúc: client mỏng, server quyết định.** Client đẩy mọi tin nhắn đến, bỏ bộ lọc từ khoá và trường `client.mode`/`client.prefilter_score`; server thêm chuẩn hoá chống lách (`PREPROCESS_VERSION = 2`), trích link từ văn bản, cache theo hash, rate limit 300/phút. ADR 004 thay ADR 003 |
| 12/12/2026 | 1.2 | — | Server chạy chế độ rules-only khi chưa có model (không trả 503 nữa); thêm golden test chạy với model thật |
| 12/12/2026 | 1.1 | — | Đồng bộ với `document/codebase.md`: WXT, `prefilter_score`, token che thực thể, trọng số fusion, mã lý do/mã lỗi mới, cột `group_id` |

---

## Phụ lục A. Ví dụ tin nhắn mẫu (cho test & demo)

| # | Tin nhắn | Mong đợi | Category |
|---|---|---|---|
| 1 | "Bên mình đang tuyển CTV làm nhiệm vụ online, mỗi đơn hoa hồng 10-30%, chỉ cần nạp trước 200k để kích hoạt tài khoản nhé" | dangerous | fake_job |
| 2 | "Vietcombank thông báo: tài khoản của quý khách sẽ bị khoá trong 24h. Vui lòng xác minh tại vietcombank-xacminh.top" | dangerous | impersonation_bank |
| 3 | "Alo em ơi chị đang kẹt chút việc, em ck giúp chị 3tr vào stk này, tối chị gửi lại liền nha, gấp lắm" | suspicious/dangerous | borrow_money |
| 4 | "Đây là cán bộ công an quận, anh/chị có liên quan đến vụ án rửa tiền, yêu cầu hợp tác và không được tiết lộ" | dangerous | impersonation_authority |
| 5 | "Bạn đọc giúp mình mã OTP vừa gửi về máy với, mình gửi nhầm số" | dangerous | phishing_account |
| 6 | "Chúc mừng bạn trúng thưởng xe SH, phí làm hồ sơ 500k, liên hệ zalo 09xx" | dangerous | prize_scam |
| 7 | "Chiều nay 5h đi ăn lẩu không mày" | safe | none |
| 8 | "TK 1234xxx890 +2,000,000VND luc 10:15 12/12. SD: 5,430,000VND. ND: tien nha thang 12" | safe (hard negative) | none |
| 9 | "Tối qua tao mượn mày 200k, tao ck trả rồi nhé, check giùm" | safe (hard negative) | none |
| 10 | "Shopee: Đơn hàng #2412xxx đang được giao, theo dõi tại shopee.vn" | safe (hard negative) | none |

## Phụ lục B. Danh sách kiểm tra trước demo
- [ ] Server `/health` trả `model_loaded: true` trên domain public
- [ ] Extension build mới nhất đã nạp, đã đồng ý quyền riêng tư, URL server đúng
- [ ] Tài khoản thử đã đăng nhập trên cả 4 nền tảng
- [ ] Đã chạy thử toàn bộ Phụ lục A
- [ ] Có video dự phòng và server local dự phòng
- [ ] Slide có số liệu F1 / Precision / Recall mới nhất
