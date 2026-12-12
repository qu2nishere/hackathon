# 🛡️ Agent Skills cho Dự Án ScamShield (Hackathon 2026)

Bộ skill dùng cho dự án: Chrome Extension (WXT + TypeScript + React) → Server FastAPI (ONNX, luật, kiểm tra link, OCR/QR) → Model NLP tiếng Việt huấn luyện offline trên Kaggle.

**Đọc kèm:** `AGENTS.md` (luật cho agent) · `document/document.md` (đặc tả, hợp đồng API) · `document/codebase.md` (cấu trúc và code khởi tạo) · `PROGRESS.md` (tiến độ).

---

## 📖 0. Ký Hiệu

| Ký hiệu | Ý nghĩa |
|---|---|
| ⭐ | **Bắt buộc**, cài ngay từ đầu |
| ➕ | **Tùy chọn**, cài khi đến giai đoạn cần |

> Mỗi vai trò chỉ dùng **1 skill**. Riêng chuỗi Superpowers phải cài đủ bộ vì các skill gọi lẫn nhau.
>
> ✅ **Đã kiểm thử 12/12/2026** trên repo sạch: 19/19 skill cài thành công, 19/19 được liên kết vào `.claude/skills`, không thiếu file tham chiếu, các script đi kèm chạy được.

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

> Chạy trong thư mục gốc repo, **không dùng cờ `-g`**. Skill chỉ cài trên máy mỗi người: `.agents/skills/`, `.claude/skills/` và `skills-lock.json` đã nằm trong `.gitignore`. **Mỗi thành viên tự chạy script** sau khi clone repo.

### Cài nhanh bằng script (cần Node.js 18+)
| Hệ điều hành | Chỉ skill bắt buộc | Bắt buộc + tùy chọn |
|---|---|---|
| macOS / Linux | `bash agent/hackathon.sh` | `bash agent/hackathon.sh --all` |
| Windows | `agent\hackathon.bat` (hoặc double-click) | `agent\hackathon.bat --all` |

Script tự chuyển về thư mục gốc repo, cài lần lượt từng skill, báo skill nào lỗi ở cuối. Muốn cài tay thì dùng các lệnh bên dưới.

> `.superpowers/` (sổ tiến độ của `executing-plans`) đã nằm trong `.gitignore`.

### 1A. Bắt buộc ⭐ (13 skill)
```bash
# Bộ nhớ tiến độ
npx skills add mattpocock/skills@handoff -y

# Chuỗi Superpowers — cài đủ, vì executing-plans gọi tới các skill và script của nhau
npx skills add obra/superpowers --skill writing-plans -y
npx skills add obra/superpowers --skill executing-plans -y
npx skills add obra/superpowers --skill subagent-driven-development -y
npx skills add obra/superpowers --skill using-git-worktrees -y
npx skills add obra/superpowers --skill finishing-a-development-branch -y
npx skills add obra/superpowers --skill requesting-code-review -y
npx skills add obra/superpowers --skill test-driven-development -y
npx skills add obra/superpowers --skill systematic-debugging -y
npx skills add obra/superpowers --skill verification-before-completion -y

# Chống code thừa · UI · bảo mật
npx skills add https://github.com/dietrichgebert/ponytail --skill ponytail -y
npx skills add anthropics/skills@frontend-design -y
npx skills add addyosmani/agent-skills --skill security-and-hardening -y
```

### 1B. Tùy chọn ➕ (6 skill)
```bash
npx skills add mattpocock/skills@setup-matt-pocock-skills -y                    # cấu hình cho to-tickets
npx skills add mattpocock/skills@to-tickets -y                                  # M0: backlog → issue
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
| **5. Plan Ledger** | `.superpowers/sdd/<plan>/progress.md` (git-ignored) | Task nào của plan đã xong, do `executing-plans` tự ghi |

### 📝 `handoff` ⭐
- **Cài:** `npx skills add mattpocock/skills@handoff -y`
- **Cách gọi:** chỉ gọi tay bằng lệnh `/handoff <phiên sau sẽ làm gì>` (agent không tự kích hoạt).
- **Công dụng:** Tóm tắt phiên hiện tại thành tài liệu bàn giao cho agent khác. Tài liệu được lưu vào **thư mục tạm của hệ điều hành** (`$TMPDIR` hoặc `/tmp`; `%TEMP%` trên Windows), **không** lưu vào repo. Tài liệu có ghi thời điểm viết và gợi ý skill cho phiên sau.
- **Để lưu vào `PROGRESS.md` cho cả nhóm:** sau khi `/handoff` xong, yêu cầu agent chép phần tiến độ vào `PROGRESS.md`. Ghi cả **selector DOM nào đã kiểm tra trên trang thật, ngày nào, ai kiểm tra**.
- **Prompt mẫu:**
  > *"/handoff Phiên sau làm EXT-11 (lấy ảnh). Hôm nay xong adapter Discord và BE-05; đang dở adapter Telegram Web A (chưa phân biệt được tin đi/đến); blocker: canvas bị tainted khi lấy ảnh Messenger."*

  > *"Chép phần đã xong, đang dở, blocker và bước tiếp theo từ tài liệu handoff vừa tạo vào `PROGRESS.md`, giữ đúng mẫu có sẵn."*

---

## 🎯 GIAI ĐOẠN 1: Chia Việc

### ✂️ `to-tickets` ➕ (kèm `setup-matt-pocock-skills`)
- **Cài:** `npx skills add mattpocock/skills@setup-matt-pocock-skills -y` và `npx skills add mattpocock/skills@to-tickets -y`
- **Chạy một lần đầu:** `/setup-matt-pocock-skills` để chọn nơi lưu ticket (GitHub Issues hoặc file cục bộ) và bộ nhãn.
- **Cách gọi:** chỉ gọi tay bằng `/to-tickets <đường dẫn spec>`.
- **Công dụng:** Cắt spec thành các ticket "lát cắt dọc" (mỗi ticket đi xuyên đủ các lớp và tự demo được), mỗi ticket ghi rõ ticket nào chặn nó.
- **Prompt mẫu:**
  > *"/to-tickets document/document.md mục 14.3 — giữ mã EXT-xx, BE-xx, ML-xx trong tiêu đề, gắn nhãn P0/P1, mỗi ticket có tiêu chí hoàn thành."*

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
- **Công dụng:** Agent tự làm tuần tự từng task trong plan, chạy test xong mới sang task tiếp. Cách skill vận hành:
  - **Tự tạo nhánh** nếu đang ở `main` (không cần xin phép) — trong dự án này nên báo trước tên nhánh, vd `feat/EXT-04-discord-adapter`.
  - **Ghi sổ tiến độ** ở `.superpowers/sdd/<plan>/progress.md`, nên mất ngữ cảnh vẫn làm tiếp đúng chỗ.
  - **Bắt buộc nạp `test-driven-development`** trước Task 1.
  - Cuối plan tự review theo `requesting-code-review`, rồi đóng nhánh theo `finishing-a-development-branch`.
- **Prompt mẫu:**
  > *"Dùng `executing-plans` làm plan `docs/plans/m1.md` trên nhánh `feat/M1-e2e-discord`. TDD chỉ áp dụng cho các file trong bảng 'Viết test TRƯỚC' của `agent/hackathon_skills.md`. Sau mỗi task chạy `pytest -q` và `ruff check app tests`, báo kết quả thật."*

### 🧩 Skill hỗ trợ của chuỗi Superpowers ⭐
Được `executing-plans` và `writing-plans` gọi tự động, thường không cần gọi trực tiếp:

| Skill | Vai trò |
|---|---|
| `subagent-driven-development` | Chứa các script dựng workspace và gói review mà `executing-plans` dùng; cũng là cách thực thi plan bằng subagent (mỗi task một subagent mới) |
| `using-git-worktrees` | Tạo không gian làm việc tách biệt cho mỗi plan |
| `requesting-code-review` | Mẫu review cuối plan (`code-reviewer.md`) |
| `finishing-a-development-branch` | Kết thúc nhánh: chạy test, chọn merge / tạo PR / giữ / bỏ |

### 🧪 `test-driven-development` ⭐
- **Cài:** `npx skills add obra/superpowers --skill test-driven-development -y`
- **Lưu ý:** `executing-plans` bắt buộc nạp skill này cho mọi task. Để không tốn thời gian ở phần phải thử trên trang thật, **ghi rõ phạm vi TDD trong prompt** (xem prompt mẫu của `executing-plans`).
- **Phạm vi áp dụng:**

| Viết test TRƯỚC | Test SAU hoặc thủ công |
|---|---|
| `server/app/services/preprocess.py` | Adapter DOM (soi DOM thật trước, rồi viết fixture) |
| `server/app/services/rules.py` | Badge, popover, popup, options |
| `server/app/services/url_checker.py` (`static_flags`) | OCR, WHOIS, Safe Browsing |
| `server/app/services/fusion.py` | Script huấn luyện trên Kaggle |
| `server/app/services/link_extract.py` | |
| `server/tests/test_evasion.py` (ca lách bộ lọc) | |
| `extension/src/lib/settings.ts` (`isAllowedServerUrl`) | |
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
- **Cách dùng:** skill tự kích hoạt cho mọi việc viết, sửa, refactor, review code. Bật cho cả phiên đến khi nói "stop ponytail" hoặc "normal mode".
- **Mức độ:** `/ponytail lite` · `/ponytail full` (mặc định) · `/ponytail ultra`
- **Prompt mẫu:**
  > *"ponytail: làm EXT-07 (trích xuất link), chỉ dùng Web API `URL` và regex, không cài thêm thư viện."*

  > *"/ponytail ultra rồi review `src/content/`: chỉ ra code thừa và abstraction không cần thiết."*

---

## 🎨 GIAI ĐOẠN 4b: UI Badge, Popup, Options

### 🎨 `frontend-design` ⭐
- **Cài:** `npx skills add anthropics/skills@frontend-design -y`
- **Yêu cầu UI của dự án:** người dùng gồm cả người lớn tuổi → chữ ≥ 13px, tương phản WCAG AA, mỗi mức rủi ro có cả biểu tượng lẫn chữ, không làm vỡ bố cục trang chat, giữ Shadow DOM, chỉ dùng `textContent`.
- **Prompt mẫu:**
  > *"Dùng `frontend-design` tinh chỉnh badge và popover trong `extension/src/content/ui/badge.ts` và `badge.css.ts` theo yêu cầu UI ở trên."*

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
  - [ ] Extension không chứa logic nhận diện (không từ khoá, không chấm điểm); văn bản gửi đi là bản gốc
  - [ ] Mọi ca trong `test_evasion.py` vẫn đạt; cache server không lưu `ocr_text`
  - [ ] Client chỉ nhận địa chỉ máy chủ `https://` (trừ localhost), Shadow DOM ở chế độ `closed`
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
  > *"Dùng `devops-engineer` tối ưu `server/Dockerfile`: giảm kích thước image, giữ `ARG WITH_OCR`, chạy bằng user không phải root, cổng 7860. Viết hướng dẫn deploy 5 bước."*

### Quy tắc secret
- Có `.env.example` (chỉ tên biến), `.env` nằm trong `.gitignore`.
- `HF_TOKEN`, `GSB_API_KEY` để trong Secrets của Hugging Face Spaces / Render / Kaggle.
- `WXT_API_KEY` của extension **không phải bí mật**, chỉ dùng để chống lạm dụng cơ bản.

---

## 📡 GIAI ĐOẠN 10: Bàn Giao

- `/handoff` ⭐ cuối mỗi phiên, rồi chép tiến độ vào `PROGRESS.md`.
- Quyết định kỹ thuật mới → thêm ADR trong `docs/adr/`.
- Đổi hợp đồng API → sửa `document.md` mục 7 và thêm dòng vào mục 18 (nhật ký thay đổi).
- Model mới → điền `training/MODEL_CARD.md` và chạy lại golden test.

---

## 🧭 Bảng Tra Nhanh

| Giai đoạn | Vai trò | Skill | Mức | Mốc |
|---|---|---|---|---|
| 0 | Bàn giao phiên | `handoff` (gọi tay) | ⭐ | Cuối mỗi phiên |
| 1 | Backlog → issue | `setup-matt-pocock-skills` + `to-tickets` (gọi tay) | ➕ | M0 |
| 2 | Hợp đồng API | `api-and-interface-design` | ➕ | Khi đổi API |
| 3 | Lập plan | `writing-plans` | ⭐ | Đầu mỗi mốc |
| 4 | Thực thi | `executing-plans` | ⭐ | M0–M6 |
| 4 | Hỗ trợ thực thi | `subagent-driven-development`, `using-git-worktrees`, `requesting-code-review`, `finishing-a-development-branch` | ⭐ | Tự động |
| 4 | TDD | `test-driven-development` | ⭐ | Mọi task (theo phạm vi) |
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
| **ML** | `writing-plans`, `systematic-debugging`, `/handoff` |
| **PM/Demo** | `/to-tickets`, `verification-before-completion`, `/handoff` |
