# 🛡️ Agent Skills cho Dự Án ScamShield (Hackathon 2026)

Bộ skill dùng cho dự án: Chrome Extension (WXT + TypeScript + React) → Server FastAPI (ONNX, luật, kiểm tra link, OCR/QR) → Model NLP tiếng Việt huấn luyện offline trên Kaggle.

**Đọc kèm:** `AGENTS.md` (luật cho agent) · `document/document.md` (đặc tả, hợp đồng API) · `document/codebase.md` (cấu trúc và code khởi tạo) · `PROGRESS.md` (tiến độ).

---

## 📖 0. Ký Hiệu

| Ký hiệu | Ý nghĩa |
|---|---|
| ⭐ | **Bắt buộc**, cài ngay từ đầu |
| ➕ | **Tùy chọn**, cài khi đến giai đoạn cần |

> Mỗi vai trò chỉ dùng **1 skill**. Trước khi cài, chạy `npx skills add <owner/repo> --list` để xác nhận skill có trong repo.

---

## 🗺️ Quy Trình

```mermaid
graph TD
    P0["0. Bộ nhớ dự án<br/>AGENTS.md · PROGRESS.md · docs/adr"] --> P1
    P1["1. Chia việc<br/>backlog document.md 14.3 → GitHub Issues"] --> P3
    P3["3. Lập plan theo mốc M0–M6"] --> P4
    P4["4. Code<br/>TDD cho logic thuần · ponytail<br/>song song: UI badge/popup"] --> Q1{"Test fail / selector vỡ?"}
    Q1 -- "Có" --> P5["5. Debug tìm nguyên nhân gốc"] --> P4
    Q1 -- "Không" --> P6["6. Nghiệm thu<br/>npm test · pytest · golden test · demo script"]
    P6 --> Q2{"Đạt?"}
    Q2 -- "Không" --> P4
    Q2 -- "Có" --> P8["8. Review + Security review"]
    P8 --> Q3{"Đạt?"}
    Q3 -- "Không" --> P4
    Q3 -- "Có" --> P9["9. Ship<br/>Commit · Docker · Deploy HTTPS · Zip extension"]
    P9 --> P10["10. Bàn giao<br/>handoff → PROGRESS.md"]
    P10 -.->|"Mốc tiếp theo"| P3
```

**Nguyên tắc:**
1. **Hợp đồng API là luật:** mọi thay đổi schema phải sửa `document.md` mục 7 trong cùng PR.
2. **Quyền riêng tư:** mỗi vòng review đều kiểm tra "có log/lưu nội dung tin nhắn không".
3. **Đo trước, tối ưu sau:** cache trong RAM là đủ cho demo.
4. **P0 trước P1:** Discord + Telegram + baseline + luật + kiểm tra link chạy end-to-end trước khi làm PhoBERT, OCR, Zalo, Messenger.

---

## 🚀 1. Cài Đặt

> Chạy trong thư mục gốc repo, **không dùng cờ `-g`**. Commit `.agents/skills` và `skills-lock.json` để cả nhóm dùng chung.

### 1A. Bắt buộc ⭐
```bash
npx skills add mattpocock/skills@handoff -y
npx skills add obra/superpowers --skill writing-plans -y
npx skills add obra/superpowers --skill executing-plans -y
npx skills add obra/superpowers --skill systematic-debugging -y
npx skills add obra/superpowers --skill verification-before-completion -y
npx skills add https://github.com/dietrichgebert/ponytail --skill ponytail -y
npx skills add anthropics/skills@frontend-design -y
npx skills add addyosmani/agent-skills --skill security-and-hardening -y
```

### 1B. Tùy chọn ➕
```bash
npx skills add mattpocock/skills@to-tickets -y                                  # M0: backlog → issue
npx skills add obra/superpowers --skill test-driven-development -y              # M1, M3: TDD logic thuần
npx skills add addyosmani/agent-skills --skill api-and-interface-design -y      # khi cần đổi API
npx skills add addyosmani/agent-skills --skill code-review-and-quality -y       # review PR
npx skills add addyosmani/agent-skills --skill git-workflow-and-versioning -y   # tag bản demo
npx skills add jeffallan/claude-skills@devops-engineer -y                       # Dockerfile / deploy
```

### 1C. Lệnh quản lý
- Xem trước: `npx skills add <owner/repo> --list`
- Danh sách đã cài: `npx skills list`
- Cập nhật: `npx skills update`
- Gỡ: `npx skills remove <tên-skill>`

---

## 🧠 GIAI ĐOẠN 0: Bộ Nhớ Dự Án

| Tầng | File | Nội dung |
|---|---|---|
| **1. System Blueprint** | `AGENTS.md` (+ `CLAUDE.md` chứa `@AGENTS.md`) | Lệnh chạy, quy tắc cấm |
| **2. Product & Design** | `document/document.md` | Persona, màu badge, câu chữ tiếng Việt |
| **3. ADR** | `docs/adr/` | Quyết định kỹ thuật và lý do |
| **4. Task State** | `PROGRESS.md` | Mốc hiện tại, việc dở, blocker, selector đã kiểm tra |

### 📝 `handoff` ⭐
- **Cài:** `npx skills add mattpocock/skills@handoff -y`
- **Công dụng:** Cuối mỗi phiên, ghi việc đã xong, việc dở, blocker và bước tiếp theo vào `PROGRESS.md`. Ghi cả **selector DOM nào đã kiểm tra trên trang thật, ngày nào, ai kiểm tra**.
- **Prompt mẫu:**
  > *"Dùng `handoff` cập nhật `PROGRESS.md`: hôm nay xong adapter Discord và BE-05 url_checker; đang dở adapter Telegram Web A (chưa phân biệt được tin đi/đến); blocker: canvas bị tainted khi lấy ảnh Messenger; bước tiếp: EXT-11."*

---

## 🎯 GIAI ĐOẠN 1: Chia Việc

### ✂️ `to-tickets` ➕
- **Cài:** `npx skills add mattpocock/skills@to-tickets -y`
- **Công dụng:** Cắt backlog thành các issue độc lập.
- **Prompt mẫu:**
  > *"Dùng `to-tickets` chuyển backlog trong `document/document.md` mục 14.3 thành GitHub Issues. Mỗi issue giữ mã (EXT-xx, BE-xx, ML-xx), có nhãn P0/P1, tiêu chí hoàn thành, và ghi rõ phụ thuộc."*

---

## 🏗️ GIAI ĐOẠN 2: Hợp Đồng API

### 🔌 `api-and-interface-design` ➕
- **Cài:** `npx skills add addyosmani/agent-skills --skill api-and-interface-design -y`
- **Khi nào dùng:** Khi cần **thêm hoặc đổi** endpoint/trường JSON.
- **Prompt mẫu:**
  > *"Dùng `api-and-interface-design` đề xuất cách thêm trường `highlight_spans` vào `AnalyzeResponse` mà không phá extension phiên bản cũ. Cập nhật `document.md` mục 7, `server/app/schemas.py` và `extension/src/lib/types.ts` cùng lúc."*

---

## 📋 GIAI ĐOẠN 3: Lập Kế Hoạch

### 🗒️ `writing-plans` ⭐
- **Cài:** `npx skills add obra/superpowers --skill writing-plans -y`
- **Công dụng:** Chia một mốc thành các micro-task 2–5 phút, nêu rõ file cần sửa, test cần viết và tiêu chí PASS.
- **Prompt mẫu:**
  > *"Đọc `AGENTS.md`, `document/document.md` và `document/codebase.md`. Dùng `writing-plans` lập kế hoạch cho **M0**: tạo toàn bộ khung repo theo `codebase.md` mục 2. Mỗi bước nêu file tạo ra và lệnh kiểm tra (`npm run compile`, `pytest -q`)."*

  > *"Dùng `writing-plans` lập kế hoạch cho **M1**: luồng end-to-end Discord → server (baseline + rules + url_checker) → badge đỏ có lý do. Chia task cho FE-Ext, BE, ML."*

**Nhánh:** mỗi issue một nhánh, ví dụ `feat/EXT-04-discord-adapter`, `fix/BE-05-typosquat-false-positive`.

---

## 💻 GIAI ĐOẠN 4: Code

### ▶️ `executing-plans` ⭐
- **Cài:** `npx skills add obra/superpowers --skill executing-plans -y`
- **Công dụng:** Làm tuần tự từng task, chạy test xong mới sang task tiếp.
- **Prompt mẫu:**
  > *"Dùng `executing-plans` làm Task 1–3 của plan M1. Sau mỗi task chạy `pytest -q` và `ruff check app tests`, báo kết quả thật trước khi sang task tiếp theo."*

### 🧪 `test-driven-development` ➕
- **Cài:** `npx skills add obra/superpowers --skill test-driven-development -y`
- **Phạm vi áp dụng:**

| Viết test TRƯỚC | Test SAU hoặc thủ công |
|---|---|
| `server/app/services/preprocess.py` | Adapter DOM (soi DOM thật trước, rồi viết fixture) |
| `server/app/services/rules.py` | Badge, popover, popup, options |
| `server/app/services/url_checker.py` (`static_flags`) | OCR, WHOIS, Safe Browsing |
| `server/app/services/fusion.py` | Script huấn luyện trên Kaggle |
| `extension/src/content/prefilter/rules.ts` | |
| `extension/src/content/extract/links.ts` | |
| Hàm `parse()` của adapter **sau khi có fixture** | |

- **Prompt mẫu:**
  > *"Làm BE-04 (`rules.py`) theo `test-driven-development`: viết test cho các ca trong `document.md` Phụ lục A trước, chạy xác nhận FAIL, rồi mới code. Phải có test cho ca 'TK 1234xxx890 +2,000,000VND' không bị bắt nhầm."*

### 🐎 `ponytail` ⭐
- **Cài:** `npx skills add https://github.com/dietrichgebert/ponytail --skill ponytail -y`
- **Công dụng:** Chống code thừa và thư viện thừa. Bậc thang tối giản cho dự án:
  1. **YAGNI:** Không thêm database, Redis, queue cho bản demo.
  2. **Tái sử dụng:** `normalizeForMatch`, `removeDiacritics`, `clean_text` đã có.
  3. **Standard Library:** `crypto.subtle`, `URL`, `urllib.parse`.
  4. **Native Platform:** `MutationObserver`, Shadow DOM, `canvas.toDataURL`, `chrome.storage`.
  5. **Thư viện đã cài:** `rapidfuzz`, `tldextract`.
  6. **Một dòng có đủ không?**
  7. Chỉ khi qua cả 6 nấc mới viết code mới.
- **Lệnh:** `/ponytail-audit`, `/ponytail-review`
- **Prompt mẫu:**
  > *"Dùng `ponytail` làm EXT-07 (trích xuất link): chỉ dùng Web API `URL` và regex, không cài thêm thư viện. Xong thì chạy `/ponytail-audit` trên `src/content/`."*

---

## 🎨 GIAI ĐOẠN 4b: UI Badge, Popup, Options

### 🎨 `frontend-design` ⭐
- **Cài:** `npx skills add anthropics/skills@frontend-design -y`
- **Yêu cầu UI của dự án:** người dùng gồm cả người lớn tuổi → chữ ≥ 13px, tương phản WCAG AA, mỗi mức rủi ro có cả biểu tượng lẫn chữ, không làm vỡ bố cục trang chat, giữ Shadow DOM, chỉ dùng `textContent`.
- **Prompt mẫu:**
  > *"Dùng `frontend-design` tinh chỉnh badge và popover trong `extension/src/content/ui/` (`codebase.md` 4.24–4.25) theo yêu cầu UI ở trên."*

  > *"Dùng `frontend-design` làm trang Options: phần đồng ý quyền riêng tư ở trên cùng, tiếng Việt ngắn gọn, công tắc rõ ràng."*

---

## 🐞 GIAI ĐOẠN 5: Debug

### 🔍 `systematic-debugging` ⭐
- **Cài:** `npx skills add obra/superpowers --skill systematic-debugging -y`
- **Công dụng:** Đặt giả thuyết → thêm log xác nhận → sửa đúng 1 chỗ.
- **Lỗi thường gặp của dự án:**
  - Selector DOM vỡ sau khi nền tảng cập nhật giao diện
  - Badge chèn trùng khi SPA đổi cuộc trò chuyện
  - Tin của chính mình bị nhận nhầm là tin đến
  - Canvas "tainted" khi chuyển ảnh sang base64
  - Kết quả ONNX lệch PyTorch, hoặc tiền xử lý server khác lúc huấn luyện
  - Tên miền chính thức bị gắn cờ typosquat nhầm
- **Prompt mẫu:**
  > *"Trên Messenger, tin tôi gửi đi vẫn bị gắn badge. Dùng `systematic-debugging`: đưa giả thuyết vì sao `isOutgoing()` trong `adapters/messenger.ts` trả sai, thêm `console.debug('[ScamShield]', ...)` để xác nhận (không log nội dung tin), rồi mới sửa."*

  > *"Model trả xác suất khác hẳn giữa notebook Kaggle và server. Dùng `systematic-debugging` kiểm tra lần lượt: `PREPROCESS_VERSION`, cờ `segment` trong `preprocess_config.json`, tokenizer, file ONNX được nạp."*

---

## ✅ GIAI ĐOẠN 6: Nghiệm Thu

### 🚦 `verification-before-completion` ⭐
- **Cài:** `npx skills add obra/superpowers --skill verification-before-completion -y`
- **Công dụng:** Không báo "đã xong" khi chưa chạy lại toàn bộ kiểm tra.
- **Bộ kiểm tra:**
  ```bash
  cd extension && npm test && npm run compile
  cd server && pytest -q && ruff check app tests
  python demo/send_samples.py
  ```
- **Kiểm tra thủ công trên từng nền tảng** (`document.md` mục 12.1): tin văn bản, tin có link, tin có ảnh, tin của mình, đổi cuộc trò chuyện, cuộn tải tin cũ, server tắt.
- **Chỉ tiêu hiệu năng** (`document.md` mục 11): văn bản + link p95 ≤ 1.5 s, có ảnh p95 ≤ 5 s, server ≤ 2 GB RAM.
- **Prompt mẫu:**
  > *"Dùng `verification-before-completion` trước khi đóng M1: chạy bộ kiểm tra ở trên, chạy golden test, xác nhận badge hiện đúng trên Discord với 10 tin trong `demo/sample_messages.json`. Báo kết quả thật, kể cả ca fail."*

---

## 🧐 GIAI ĐOẠN 8: Review & Bảo Mật

### 🛡️ `security-and-hardening` ⭐
- **Cài:** `npx skills add addyosmani/agent-skills --skill security-and-hardening -y`
- **Checklist bảo mật của dự án:**
  - [ ] Không log, lưu hay cache `text`, `ocr_text`, ảnh, URL đầy đủ (chỉ log domain)
  - [ ] Mở link rút gọn có chặn IP nội bộ/localhost (chống SSRF), tối đa 5 lần chuyển hướng, timeout 3 s, không chạy JS
  - [ ] CORS chỉ cho phép `chrome-extension://<ID>` ở production
  - [ ] Dữ liệu từ server đưa vào DOM bằng `textContent`, không `innerHTML`
  - [ ] Ảnh được kiểm tra định dạng bằng Pillow, có giới hạn kích thước và số pixel
  - [ ] Extension chỉ xin quyền `storage` + host permissions cần thiết
  - [ ] `.env`, `HF_TOKEN`, `GSB_API_KEY` không bị commit
  - [ ] Lỗi 422 không trả lại nội dung tin nhắn
- **Prompt mẫu:**
  > *"Dùng `security-and-hardening` rà git diff theo checklist bảo mật trong `agent/hackathon_skills.md` Giai đoạn 8. Liệt kê từng mục đạt/chưa đạt kèm dòng code cụ thể."*

### 🔎 `code-review-and-quality` ➕
- **Cài:** `npx skills add addyosmani/agent-skills --skill code-review-and-quality -y`
- **Thêm 2 trục riêng** vào 5 trục mặc định:
  - **Đúng hợp đồng API:** tên trường, kiểu dữ liệu, mã lỗi khớp `document.md` mục 7
  - **Đúng `AGENTS.md`:** selector trong `SELECTORS`, chuỗi hiển thị tiếng Việt, không `any`, có type hints
- **Prompt mẫu:**
  > *"Dùng `code-review-and-quality` review PR này theo 5 trục mặc định, cộng thêm 2 trục: đúng hợp đồng API trong `document.md` mục 7 và đúng luật trong `AGENTS.md`."*

---

## 🚢 GIAI ĐOẠN 9: Ship

### 🌿 `git-workflow-and-versioning` ➕
- **Cài:** `npx skills add addyosmani/agent-skills --skill git-workflow-and-versioning -y`
- **Dùng cho:** Conventional Commits (`feat(ext): …`, `fix(server): …`), tag bản demo, `CHANGELOG.md`.
- **Prompt mẫu:**
  > *"Dùng `git-workflow-and-versioning` chuẩn bị bản demo: tăng version trong `extension/package.json` và `server/app/main.py`, viết CHANGELOG ngắn, tạo tag `v0.1.0-demo`."*

### 🐳 `devops-engineer` ➕
- **Cài:** `npx skills add jeffallan/claude-skills@devops-engineer -y`
- **Dùng cho:** Dockerfile server (không OCR cho P0, có OCR cho P1), deploy Hugging Face Spaces hoặc Render.
- **Prompt mẫu:**
  > *"Dùng `devops-engineer` tối ưu `server/Dockerfile` (`codebase.md` 5.19): giảm kích thước image, giữ `ARG WITH_OCR`, chạy bằng user không phải root, cổng 7860. Viết hướng dẫn deploy 5 bước."*

### Quy tắc secret
- Có `.env.example` (chỉ tên biến), `.env` nằm trong `.gitignore`.
- `HF_TOKEN`, `GSB_API_KEY` để trong Secrets của Hugging Face Spaces / Render / Kaggle.
- `WXT_API_KEY` của extension **không phải bí mật**, chỉ dùng để chống lạm dụng cơ bản.

---

## 📡 GIAI ĐOẠN 10: Bàn Giao

- `handoff` ⭐ cuối mỗi phiên → `PROGRESS.md`.
- Quyết định kỹ thuật mới → thêm ADR trong `docs/adr/`.
- Đổi hợp đồng API → sửa `document.md` mục 7 và thêm dòng vào mục 18 (nhật ký thay đổi).
- Model mới → điền `training/MODEL_CARD.md` và chạy lại golden test.

---

## 🧭 Bảng Tra Nhanh

| Giai đoạn | Vai trò | Skill | Mức | Mốc |
|---|---|---|---|---|
| 0 | Bộ nhớ tiến độ | `handoff` | ⭐ | Mọi phiên |
| 1 | Backlog → issue | `to-tickets` | ➕ | M0 |
| 2 | Hợp đồng API | `api-and-interface-design` | ➕ | Khi đổi API |
| 3 | Lập plan | `writing-plans` | ⭐ | Đầu mỗi mốc |
| 4 | Thực thi | `executing-plans` | ⭐ | M0–M6 |
| 4 | TDD logic thuần | `test-driven-development` | ➕ | M1, M3 |
| 4 | Chống code thừa | `ponytail` | ⭐ | Mọi lúc |
| 4b | UI | `frontend-design` | ⭐ | M1, M5 |
| 5 | Debug | `systematic-debugging` | ⭐ | Khi có lỗi |
| 6 | Nghiệm thu | `verification-before-completion` | ⭐ | Cuối mỗi mốc |
| 8 | Bảo mật | `security-and-hardening` | ⭐ | Mỗi PR |
| 8 | Review | `code-review-and-quality` | ➕ | Mỗi PR |
| 9 | Git & tag | `git-workflow-and-versioning` | ➕ | M6 |
| 9 | Docker & deploy | `devops-engineer` | ➕ | M2, M4 |

### Theo vai trò thành viên

| Vai trò | Skill dùng nhiều nhất |
|---|---|
| **FE-Ext** | `writing-plans`, `executing-plans`, `systematic-debugging`, `frontend-design`, `ponytail` |
| **BE** | `test-driven-development`, `security-and-hardening`, `devops-engineer` |
| **ML** | `writing-plans`, `systematic-debugging`, `handoff` |
| **PM/Demo** | `to-tickets`, `verification-before-completion`, `handoff` |
