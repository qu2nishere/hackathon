# CODEBASE BLUEPRINT — ScamShield (Hackathon 2026)

> **Phiên bản:** 1.0 — 12/12/2026
> **Đi kèm:** `document/document.md` (đặc tả nghiệp vụ & hợp đồng API) và `agent/RECOMMENDED_SKILLS.md` (cẩm nang skill cho AI agent)
> **Mục đích:** Đây là bản dựng **toàn bộ codebase**: cấu hình agent & skill, cây thư mục, và **nội dung khởi tạo của từng file**. Một người (hoặc AI agent) chỉ cần đọc file này + `document.md` là có thể tạo repo và bắt tay code ngay.

---

## 0. Cách dùng file này

1. **Đọc `document.md` mục 1–7 trước** để hiểu bài toán và hợp đồng API.
2. Làm theo **mục 1** và `agent/hackathon_skills.md` để cài skill và tạo các file bộ nhớ cho agent (`AGENTS.md`, `PROGRESS.md`).
3. Tạo cây thư mục ở **mục 2**, rồi copy nội dung từng file ở **mục 3–6** (mỗi khối code có tiêu đề là đường dẫn file).
4. Chạy lệnh ở **mục 8** để kiểm tra mọi thứ khởi động được.
5. Làm việc theo quy trình **mục 7** (mỗi mốc M0–M6 dùng skill nào, prompt mẫu ra sao).

**Quy ước trong file:**
- `// VERIFY:` hoặc `# VERIFY:` = giả định **chưa kiểm chứng trên trang/thư viện thật**, phải kiểm tra trước khi dựa vào.
- `// TODO(P1)` = việc để làm sau mốc P0.
- Code ở đây là **khung chạy được tối thiểu (P0) + chỗ móc cho P1**, không phải bản cuối. Khi sửa, giữ nguyên tên trường JSON và mã lỗi theo `document.md` mục 7.

### 0.1. Những điểm file này cập nhật so với `document.md` v1.0
| Điểm | document.md v1.0 | codebase.md (đã áp dụng, document.md đã sửa theo) |
|---|---|---|
| Build tool extension | Vite + CRXJS hoặc WXT | **WXT** (bảo trì đều hơn, có sẵn React/TS) |
| Trường `client.prefilterScore` | camelCase | **`client.prefilter_score`** (thống nhất snake_case) |
| Token che thực thể khi tiền xử lý | `<URL>`, `<PHONE>`… | **`urltoken`, `phonetoken`, `accounttoken`, `moneytoken`** (không bị bộ tách từ cắt vụn) |
| Trọng số fusion | text 0.65, image 0.55, url 0.8 | **text 0.85, image 0.7, url 0.85**, rules 0.5 (để tin lừa đảo chỉ có văn bản, model rất chắc chắn vẫn đạt mức `dangerous`) |
| Mã lý do bổ sung | — | `RULE_JOB_OFFER`, `RULE_PRIZE`, `RULE_INVESTMENT`, `URL_PHISHING_PATTERN` |
| Mã lỗi bổ sung | — | `400 INVALID_IMAGE`, `401 INVALID_API_KEY` |
| Cột dữ liệu bổ sung | — | `group_id` (gom các biến thể synthetic của cùng một mẫu gốc) |
| OCR | PaddleOCR | PaddleOCR **hoặc** EasyOCR (tự chọn cái cài được), cài tách riêng qua `requirements-ocr.txt` |

---

## 1. Thiết lập AI Agent & Skill (theo `agent/RECOMMENDED_SKILLS.md`)

### 1.1. Bộ skill chọn cho dự án này

Cẩm nang viết cho web thương mại điện tử nên có nhiều skill không cần (DB, Redis, k6, Sentry, drawio, landing page). Với dự án **Chrome Extension + FastAPI + model NLP** trong hackathon, chọn bộ gọn sau, **mỗi vai trò chỉ 1 skill**:

| Giai đoạn (theo cẩm nang) | Vai trò | Skill | Mức |
|---|---|---|---|
| 0 | Bộ nhớ tiến độ | `mattpocock/skills@handoff` | Bắt buộc |
| 1 | Cắt backlog → issue | `mattpocock/skills@to-tickets` | Tùy chọn (spec đã có, bỏ `grill-me`, `to-spec`) |
| 2 | Giữ hợp đồng API | `addyosmani/agent-skills --skill api-and-interface-design` | Tùy chọn |
| 3 | Lập plan | `obra/superpowers@writing-plans` | Bắt buộc |
| 4 | Thực thi plan | `obra/superpowers@executing-plans` | Bắt buộc |
| 4 | TDD (chỉ phần logic thuần, xem 1.4) | `obra/superpowers@test-driven-development` | Tùy chọn |
| 4 | Chống code thừa | `ponytail` | Bắt buộc |
| 4b | UI popup/badge | `anthropics/skills@frontend-design` | Bắt buộc |
| 5 | Debug | `obra/superpowers@systematic-debugging` | Bắt buộc |
| 6 | Cổng nghiệm thu | `obra/superpowers@verification-before-completion` | Bắt buộc |
| 8 | Review | `addyosmani/agent-skills --skill code-review-and-quality` | Tùy chọn |
| 8 | Bảo mật | `addyosmani/agent-skills --skill security-and-hardening` | Bắt buộc |
| 9 | Git | `addyosmani/agent-skills --skill git-workflow-and-versioning` | Tùy chọn |
| 9 | Docker | `jeffallan/claude-skills@devops-engineer` | Tùy chọn |

**Không dùng:** `graphify` (repo nhỏ), các skill database/Redis/k6/Sentry/observability, `impeccable`/`hallmark`/`taste-skill` (dành cho landing page), Playwright E2E (extension cần đăng nhập thật, tốn công dựng — test thủ công theo checklist).

> ⚠️ Tên skill lấy từ cẩm nang và **chưa được kiểm chứng lại**. Trước khi cài, chạy `npx skills add <owner/repo> --list` để xem repo thật sự có skill nào. Thiếu skill nào thì bỏ qua, `AGENTS.md` + `document.md` đủ để agent làm việc.

### 1.2. Lệnh cài skill
Lệnh cài, script cài nhanh (`agent/hackathon.sh`, `agent/hackathon.bat`) và prompt mẫu cho từng giai đoạn nằm ở **`agent/hackathon_skills.md`**. Danh sách ở bảng 1.1 là bản đầu; danh sách đã kiểm thử và đầy đủ phụ thuộc là ở `agent/hackathon_skills.md`.

### 1.3. Năm tầng bộ nhớ (cẩm nang Giai đoạn 0) áp dụng cho dự án
| Tầng | File trong repo | Ghi chú |
|---|---|---|
| 1. System Blueprint | `AGENTS.md` (+ `CLAUDE.md` chỉ chứa 1 dòng `@AGENTS.md`) | Nội dung ở 3.3 |
| 2. Product/Design | `document/document.md` | Không cần `PRODUCT.md`/`DESIGN.md` riêng; màu badge ở document.md 6.11 |
| 3. ADR | `docs/adr/` | 3 ADR đầu tiên ở 3.6 |
| 4. Task State | `PROGRESS.md` | Cuối phiên gọi `/handoff`, rồi chép tiến độ vào `PROGRESS.md` (handoff tự lưu vào thư mục tạm, không lưu vào repo) |
| 5. Knowledge Graph | (bỏ qua) | Repo nhỏ, đọc trực tiếp |

### 1.4. Phạm vi TDD (để không tốn thời gian hackathon)
| Viết test TRƯỚC (TDD) | Test SAU hoặc thủ công |
|---|---|
| `server/app/services/preprocess.py`, `rules.py`, `url_checker.py` (phần tĩnh), `fusion.py` | Adapter DOM (viết fixture sau khi đã soi DOM thật) |
| `extension/src/content/prefilter/rules.ts`, `extract/links.ts` | Badge UI, popup, options |
| Hàm `parse()` của adapter **khi đã có fixture** | OCR, WHOIS, Safe Browsing (gọi mạng thật) |

---

## 2. Cây thư mục đầy đủ

```
Hackathon2026/
├── AGENTS.md
├── CLAUDE.md
├── PROGRESS.md
├── README.md
├── .gitignore
├── .editorconfig
├── agent/
│   ├── RECOMMENDED_SKILLS.md
│   └── hackathon_skills.md          # bộ skill cho dự án này
├── document/
│   ├── document.md
│   └── codebase.md                  # file này
├── docs/
│   └── adr/
│       ├── 001-kaggle-offline-training.md
│       ├── 002-wxt-for-extension.md
│       └── 003-prefilter-privacy.md
├── extension/
│   ├── package.json
│   ├── wxt.config.ts
│   ├── tsconfig.json
│   ├── vitest.config.ts
│   ├── tailwind.config.js
│   ├── postcss.config.js
│   ├── .env.example
│   ├── public/icon/                 # 16.png 32.png 48.png 128.png
│   ├── src/
│   │   ├── entrypoints/
│   │   │   ├── background.ts
│   │   │   ├── content.ts
│   │   │   ├── popup/
│   │   │   │   ├── index.html
│   │   │   │   ├── main.tsx
│   │   │   │   └── App.tsx
│   │   │   └── options/
│   │   │       ├── index.html
│   │   │       ├── main.tsx
│   │   │       └── App.tsx
│   │   ├── lib/
│   │   │   ├── constants.ts
│   │   │   ├── types.ts
│   │   │   ├── messages.ts
│   │   │   ├── settings.ts
│   │   │   ├── hash.ts
│   │   │   ├── text.ts
│   │   │   ├── api.ts
│   │   │   ├── cache.ts
│   │   │   └── stats.ts
│   │   ├── content/
│   │   │   ├── observer.ts
│   │   │   ├── pipeline.ts
│   │   │   ├── adapters/
│   │   │   │   ├── types.ts
│   │   │   │   ├── utils.ts
│   │   │   │   ├── index.ts
│   │   │   │   ├── discord.ts
│   │   │   │   ├── telegram.ts
│   │   │   │   ├── zalo.ts
│   │   │   │   └── messenger.ts
│   │   │   ├── extract/
│   │   │   │   ├── links.ts
│   │   │   │   └── images.ts
│   │   │   ├── prefilter/
│   │   │   │   ├── rules.ts
│   │   │   │   └── keywords.vi.json
│   │   │   └── ui/
│   │   │       ├── badge.ts
│   │   │       ├── badge.css.ts
│   │   │       └── linkGuard.ts
│   │   └── assets/
│   │       └── tailwind.css
│   └── tests/
│       ├── prefilter.test.ts
│       ├── links.test.ts
│       ├── fixtures/                # HTML đã ẩn danh của từng nền tảng
│       └── adapters/
│           └── telegram.test.ts
├── server/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── requirements-ocr.txt
│   ├── requirements-dev.txt
│   ├── pyproject.toml
│   ├── .env.example
│   ├── models/.gitkeep
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py
│   │   ├── config.py
│   │   ├── errors.py
│   │   ├── deps.py
│   │   ├── schemas.py
│   │   ├── api/
│   │   │   ├── __init__.py
│   │   │   ├── health.py
│   │   │   ├── v1_analyze.py
│   │   │   └── v1_feedback.py
│   │   ├── services/
│   │   │   ├── __init__.py
│   │   │   ├── resources.py
│   │   │   ├── pipeline.py
│   │   │   ├── preprocess.py
│   │   │   ├── text_classifier.py
│   │   │   ├── rules.py
│   │   │   ├── url_checker.py
│   │   │   ├── fusion.py
│   │   │   ├── images.py
│   │   │   ├── ocr.py
│   │   │   └── qr.py
│   │   └── data/
│   │       ├── brand_domains.json
│   │       ├── whitelist_domains.txt
│   │       ├── blacklist_domains.txt
│   │       └── shorteners.txt
│   └── tests/
│       ├── conftest.py
│       ├── test_preprocess.py
│       ├── test_rules.py
│       ├── test_url_checker.py
│       ├── test_fusion.py
│       ├── test_api.py
│       └── golden.jsonl
├── training/
│   ├── requirements.txt
│   ├── LABELING_GUIDE.md
│   ├── MODEL_CARD.md
│   ├── data/
│   │   ├── template.csv
│   │   ├── raw/                     # gitignore
│   │   └── processed/               # train.csv val.csv test.csv
│   ├── scripts/
│   │   ├── _paths.py
│   │   ├── clean.py
│   │   ├── split.py
│   │   ├── augment_prompts.py
│   │   ├── train_baseline.py
│   │   ├── finetune_transformer.py
│   │   └── export_onnx.py
│   └── notebooks/
│       └── kaggle_finetune.ipynb    # chỉ gọi các script trên
└── demo/
    ├── scenarios.md
    └── sample_messages.json
```

---

## 3. File gốc của repo

### 3.1. `.gitignore`
```gitignore
# OS / editor
.DS_Store
Thumbs.db
.idea/
.vscode/*
!.vscode/extensions.json

# Node / extension
node_modules/
extension/.output/
extension/.wxt/
extension/stats.html
*.zip

# Python
__pycache__/
*.py[cod]
.venv/
.pytest_cache/
.ruff_cache/

# Env & secrets
.env
.env.*
!.env.example

# Sổ tiến độ của skill executing-plans
.superpowers/

# Model & dữ liệu
server/models/*
!server/models/.gitkeep
server/feedback/
training/data/raw/
training/outputs/
*.onnx
*.joblib
*.safetensors
*.bin
```
> Sau khi thêm file này: `git rm --cached .DS_Store` để bỏ theo dõi file đã lỡ commit.

### 3.2. `.editorconfig`
```ini
root = true

[*]
charset = utf-8
end_of_line = lf
insert_final_newline = true
indent_style = space
indent_size = 2
trim_trailing_whitespace = true

[*.py]
indent_size = 4
```
> `README.md` hiện tại đang ở mã hoá **UTF-16**, cần lưu lại bằng UTF-8 (nội dung mới ở 3.5).

### 3.3. `AGENTS.md`
````markdown
# AGENTS.md — Luật dự án ScamShield

## Bối cảnh
Hệ thống cảnh báo lừa đảo qua tin nhắn gồm 3 phần: Chrome Extension (WXT + TS + React) đọc DOM của
Zalo/Messenger/Telegram/Discord Web → Server FastAPI chạy model ONNX + luật + kiểm tra link + OCR/QR →
Model PhoBERT/viSoBERT huấn luyện OFFLINE trên Kaggle. Server KHÔNG gọi Kaggle khi chạy.

## Đọc trước khi làm
1. `document/document.md` — đặc tả, hợp đồng API (mục 7) là ranh giới giữa các phần.
2. `document/codebase.md` — cấu trúc thư mục, nội dung khởi tạo từng file.
3. `PROGRESS.md` — việc đang làm dở.

## Lệnh
- Extension: `cd extension && npm install && npm run dev` | test: `npm test` | typecheck: `npm run compile`
- Server: `cd server && source .venv/bin/activate && uvicorn app.main:app --reload --port 8000`
  | test: `pytest -q` | lint: `ruff check app tests`
- Baseline: `python training/scripts/train_baseline.py`

## Quy tắc BẮT BUỘC
- KHÔNG log, lưu hay cache nội dung tin nhắn, `ocr_text`, ảnh, URL đầy đủ (chỉ log domain).
- KHÔNG đổi tên trường/kiểu dữ liệu API mà không cập nhật `document.md` mục 7 trong cùng PR.
- JSON API dùng `snake_case`. Cài đặt nội bộ extension dùng `camelCase`.
- Selector DOM của mỗi nền tảng nằm trong object `SELECTORS` đầu file adapter, kèm ngày kiểm tra.
- Không dùng class CSS bị mã hoá (vd `x1n2onr6`) làm selector.
- Chuỗi hiển thị cho người dùng: tiếng Việt. Tên biến/hàm/comment kỹ thuật: tiếng Anh.
- TypeScript strict, không `any` nếu tránh được. Python có type hints, Pydantic cho dữ liệu vào/ra.
- Không hard-code secret; `.env` không commit; chỉ commit `.env.example`.
- Không cài thêm dependency khi stdlib/Web API/thư viện sẵn có làm được (skill `ponytail`).
- Render nội dung từ server vào DOM bằng `textContent`, KHÔNG dùng `innerHTML` với dữ liệu động.
- `preprocess.py` của server là bản DUY NHẤT; training import lại, không copy.

## Quy trình
- Việc lớn: `writing-plans` → `executing-plans`. Lỗi: `systematic-debugging`. Trước khi báo xong:
  `verification-before-completion` (chạy test + typecheck + lint).
- Cuối phiên: gọi `/handoff`, rồi chép tiến độ vào `PROGRESS.md`.
- Thư mục `.superpowers/` (sổ tiến độ của `executing-plans`) phải nằm trong `.gitignore`.
- Commit: Conventional Commits (`feat(ext): ...`, `fix(server): ...`), nhánh `feat/<mã-issue>-<mô-tả>`.

## Ưu tiên
P0 trước (Discord, Telegram, baseline TF-IDF, luật, URL checker, deploy). P1 sau (PhoBERT, OCR/QR,
Zalo, Messenger). Khi chưa rõ, xem `document.md` mục 17.2 (phương án mặc định).
````

### 3.4. `CLAUDE.md`
```markdown
@AGENTS.md
```

### 3.5. `README.md`
````markdown
# ScamShield — Cảnh báo lừa đảo qua tin nhắn

Chrome Extension + Server FastAPI + Model NLP tiếng Việt, cảnh báo tin nhắn, hình ảnh và đường link
lừa đảo trên Zalo Web, Facebook Messenger, Telegram Web và Discord.

- Đặc tả: [document/document.md](document/document.md)
- Bản dựng codebase: [document/codebase.md](document/codebase.md)
- Luật cho AI agent: [AGENTS.md](AGENTS.md)

## Chạy nhanh
```bash
# Server
cd server && python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt && cp .env.example .env
uvicorn app.main:app --reload --port 8000        # Swagger: http://localhost:8000/docs

# Extension
cd extension && npm install && npm run dev       # WXT tự mở Chrome có nạp extension
```

## Cấu trúc
`extension/` · `server/` · `training/` · `demo/` · `document/` · `docs/adr/`
````

### 3.6. ADR khởi tạo (`docs/adr/`)
`001-kaggle-offline-training.md`
```markdown
# ADR 001: Kaggle chỉ dùng để huấn luyện offline
- Trạng thái: Chấp nhận — 12/12/2026
- Bối cảnh: Ý tưởng ban đầu là server "gọi Kaggle" để lấy kết quả. Kaggle Notebook không phải dịch vụ suy luận, không có API realtime.
- Quyết định: Huấn luyện trên Kaggle → xuất ONNX INT8 → đẩy Hugging Face Hub → server tải về và nạp vào RAM khi khởi động.
- Hệ quả: Độ trễ thấp, chạy CPU được. Cập nhật model = đẩy phiên bản mới lên Hub và khởi động lại server.
```
`002-wxt-for-extension.md`
```markdown
# ADR 002: Dùng WXT làm framework build extension
- Trạng thái: Chấp nhận — 12/12/2026
- Phương án: Vite + CRXJS, WXT, Plasmo, tự cấu hình Vite.
- Quyết định: WXT — hỗ trợ MV3, hot reload, React module, `browser` API thống nhất, test với Vitest qua `wxt/testing`.
- Hệ quả: Cấu trúc thư mục theo quy ước WXT (`src/entrypoints/*`). Biến môi trường phải có tiền tố `WXT_`.
```
`003-prefilter-privacy.md`
```markdown
# ADR 003: Lọc sơ bộ trên trình duyệt trước khi gửi server
- Trạng thái: Chấp nhận — 12/12/2026
- Bối cảnh: Gửi mọi tin nhắn riêng tư lên server gây lo ngại quyền riêng tư và tốn tài nguyên.
- Quyết định: Mặc định chỉ gửi tin có điểm pre-filter ≥ 0.2, hoặc có link, hoặc có ảnh. Chế độ "Kiểm tra mọi tin" là tùy chọn.
- Hệ quả: Có thể bỏ sót tin lừa đảo không chứa từ khoá nào; chấp nhận để đổi lấy quyền riêng tư. Theo dõi tỉ lệ bỏ sót trên tập test.
```

### 3.7. `PROGRESS.md`
```markdown
# PROGRESS — cập nhật cuối mỗi phiên (sau `/handoff`)

## Mốc hiện tại
M0 — Khởi tạo repo

## Đã xong
- [x] document/document.md, document/codebase.md

## Đang làm
- [ ] (ai) — (việc) — (nhánh)

## Blockers
- (none)

## Bước tiếp theo
1. Tạo khung thư mục theo codebase.md mục 2
2. EXT-01, BE-01, ML-01 (xem document.md 14.3)

## Ghi chú cho phiên sau
- Selector DOM đã kiểm tra: (nền tảng — ngày — người)
```

---

## 4. Chrome Extension (`extension/`)

> Khởi tạo nhanh: `npx wxt@latest init extension --template react` rồi thay/bổ sung các file dưới đây. Phiên bản thư viện trong `package.json` là mốc tối thiểu; dùng bản mới nhất khi cài.

### 4.1. `extension/package.json`
```json
{
  "name": "scamshield-extension",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "wxt",
    "dev:edge": "wxt -b edge",
    "build": "wxt build",
    "zip": "wxt zip",
    "compile": "tsc --noEmit",
    "test": "vitest run",
    "test:watch": "vitest",
    "postinstall": "wxt prepare"
  },
  "dependencies": {
    "react": "^18.3.1",
    "react-dom": "^18.3.1"
  },
  "devDependencies": {
    "@types/react": "^18.3.0",
    "@types/react-dom": "^18.3.0",
    "@wxt-dev/module-react": "^1.1.0",
    "autoprefixer": "^10.4.20",
    "jsdom": "^25.0.0",
    "postcss": "^8.4.47",
    "tailwindcss": "^3.4.14",
    "typescript": "^5.6.0",
    "vitest": "^2.1.0",
    "wxt": "^0.20.0"
  }
}
```

### 4.2. `extension/wxt.config.ts`
```ts
import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'ScamShield - Cảnh báo lừa đảo',
    description:
      'Cảnh báo tin nhắn, hình ảnh và đường link lừa đảo trên Zalo, Messenger, Telegram, Discord.',
    permissions: ['storage'],
    host_permissions: [
      'https://chat.zalo.me/*',
      'https://www.facebook.com/*',
      'https://www.messenger.com/*',
      'https://web.telegram.org/*',
      'https://discord.com/*',
      'http://localhost:8000/*',
      'https://*.hf.space/*', // VERIFY: đổi thành domain server thật khi deploy
    ],
  },
});
```

### 4.3. `extension/tsconfig.json`, `vitest.config.ts`, Tailwind, `.env.example`
```json
{
  "extends": "./.wxt/tsconfig.json",
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "resolveJsonModule": true,
    "jsx": "react-jsx"
  }
}
```
```ts
// vitest.config.ts
import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing';

export default defineConfig({
  plugins: [WxtVitest()],
  test: { environment: 'jsdom' },
});
```
```js
// tailwind.config.js
export default {
  content: ['./src/entrypoints/**/*.{html,tsx}'],
  theme: { extend: {} },
  plugins: [],
};
```
```js
// postcss.config.js
export default { plugins: { tailwindcss: {}, autoprefixer: {} } };
```
```css
/* src/assets/tailwind.css — chỉ dùng cho popup/options, KHÔNG chèn vào trang chat */
@tailwind base;
@tailwind components;
@tailwind utilities;
```
```bash
# .env.example  (WXT chỉ đọc biến có tiền tố WXT_). Khoá này nằm trong extension nên KHÔNG phải bí mật.
WXT_SERVER_URL=http://localhost:8000
WXT_API_KEY=dev-key-123
```

### 4.4. `src/lib/constants.ts`
```ts
export const CLIENT_VERSION = '0.1.0';
export const DEFAULT_SERVER_URL: string = import.meta.env.WXT_SERVER_URL ?? 'http://localhost:8000';
export const CLIENT_API_KEY: string = import.meta.env.WXT_API_KEY ?? 'dev-key-123';

export const PLATFORM_MATCHES = [
  'https://chat.zalo.me/*',
  'https://www.facebook.com/*',
  'https://www.messenger.com/*',
  'https://web.telegram.org/*',
  'https://discord.com/*',
];

// Observer
export const DEBOUNCE_MS = 300;
export const INITIAL_SCAN_LIMIT = 20;
export const CONTAINER_RETRY_MS = 1000;
export const CONTAINER_MAX_RETRIES = 30;

// Trích xuất
export const MAX_TEXT_LENGTH = 5000;
export const MIN_TEXT_LENGTH_ALL_MODE = 10;
export const MAX_LINKS = 5;
export const MAX_IMAGES = 3;
export const MIN_IMAGE_SIDE = 80;
export const IMAGE_MAX_EDGE = 1280;
export const IMAGE_QUALITY = 0.8;
export const IMAGE_MAX_BYTES = 1.5 * 1024 * 1024;

// Pre-filter
export const PREFILTER_THRESHOLD = 0.2;

// Mạng & cache
export const REQUEST_TIMEOUT_MS = 8000;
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
```

### 4.5. `src/lib/types.ts`
```ts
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
```

### 4.6. `src/lib/messages.ts`
```ts
import type { AnalyzeRequest, AnalyzeResponse, FeedbackRequest, HealthResponse } from './types';

export type ExtMessage =
  | { type: 'ANALYZE'; payload: AnalyzeRequest; cacheKey: string }
  | { type: 'FEEDBACK'; payload: FeedbackRequest }
  | { type: 'HEALTH' };

export type AnalyzeReply =
  | { ok: true; result: AnalyzeResponse; cached: boolean }
  | { ok: false; error: string; status: number };

export type HealthReply = { ok: true; health: HealthResponse } | { ok: false; error: string };
export type FeedbackReply = { ok: boolean };
```

### 4.7. `src/lib/settings.ts`
```ts
import { DEFAULT_SERVER_URL } from './constants';
import type { Platform } from './types';

export interface Settings {
  consentGiven: boolean;
  enabled: boolean;
  platforms: Record<Platform, boolean>;
  serverUrl: string;
  mode: 'prefilter' | 'all';
  analyzeImages: boolean;
  showSafeBadge: boolean;
  scanOwnMessages: boolean;
  feedbackIncludeText: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  consentGiven: false,
  enabled: true,
  platforms: { zalo: true, messenger: true, telegram: true, discord: true },
  serverUrl: DEFAULT_SERVER_URL,
  mode: 'prefilter',
  analyzeImages: true,
  showSafeBadge: false,
  scanOwnMessages: false,
  feedbackIncludeText: false,
};

const KEY = 'settings';

function merge(stored: Partial<Settings> | undefined): Settings {
  return {
    ...DEFAULT_SETTINGS,
    ...(stored ?? {}),
    platforms: { ...DEFAULT_SETTINGS.platforms, ...(stored?.platforms ?? {}) },
  };
}

export async function getSettings(): Promise<Settings> {
  const r = await browser.storage.local.get(KEY);
  return merge(r[KEY] as Partial<Settings> | undefined);
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = merge({ ...(await getSettings()), ...patch });
  await browser.storage.local.set({ [KEY]: next });
  return next;
}

export function onSettingsChanged(cb: (s: Settings) => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    const change = changes[KEY];
    if (area === 'local' && change) cb(merge(change.newValue as Partial<Settings>));
  });
}
```

### 4.8. `src/lib/hash.ts`, `src/lib/text.ts`
```ts
// hash.ts
export async function sha256(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
```
```ts
// text.ts
export function removeDiacritics(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
}

/** Chữ thường + bỏ dấu + gộp khoảng trắng — dùng để so khớp từ khoá. */
export function normalizeForMatch(s: string): string {
  return removeDiacritics(s.toLowerCase()).replace(/\s+/g, ' ').trim();
}

export function textOf(el: Element): string {
  const t = (el as HTMLElement).innerText ?? el.textContent ?? '';
  return t.replace(/\s+\n/g, '\n').trim();
}
```

### 4.9. `src/lib/api.ts`
```ts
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
```

### 4.10. `src/lib/cache.ts`, `src/lib/stats.ts`
```ts
// cache.ts — chỉ lưu hash → kết quả, đã bỏ ocr_text. storage.session mất khi đóng trình duyệt.
import { CACHE_MAX_ENTRIES, CACHE_TTL_MS } from './constants';
import type { AnalyzeResponse } from './types';

type Entry = { r: AnalyzeResponse; t: number };
const KEY = 'analyzeCache';

async function load(): Promise<Record<string, Entry>> {
  const r = await browser.storage.session.get(KEY);
  return (r[KEY] as Record<string, Entry> | undefined) ?? {};
}

export async function cacheGet(key: string): Promise<AnalyzeResponse | null> {
  const all = await load();
  const e = all[key];
  if (!e) return null;
  if (Date.now() - e.t > CACHE_TTL_MS) {
    delete all[key];
    await browser.storage.session.set({ [KEY]: all });
    return null;
  }
  return e.r;
}

export async function cacheSet(key: string, r: AnalyzeResponse): Promise<void> {
  const all = await load();
  const stripped: AnalyzeResponse = {
    ...r,
    image_analysis: r.image_analysis.map((i) => ({ ...i, ocr_text: '' })),
  };
  all[key] = { r: stripped, t: Date.now() };
  const keys = Object.keys(all);
  if (keys.length > CACHE_MAX_ENTRIES) {
    keys
      .sort((a, b) => all[a]!.t - all[b]!.t)
      .slice(0, keys.length - CACHE_MAX_ENTRIES)
      .forEach((k) => delete all[k]);
  }
  await browser.storage.session.set({ [KEY]: all });
}
```
```ts
// stats.ts — thống kê trong phiên, hiển thị ở popup
const KEY = 'stats';
export interface Stats { checked: number; warned: number }

export async function getStats(): Promise<Stats> {
  const r = await browser.storage.session.get(KEY);
  return (r[KEY] as Stats | undefined) ?? { checked: 0, warned: 0 };
}

export async function bumpStats(warned: boolean): Promise<Stats> {
  const s = await getStats();
  const next = { checked: s.checked + 1, warned: s.warned + (warned ? 1 : 0) };
  await browser.storage.session.set({ [KEY]: next });
  await browser.action.setBadgeText({ text: next.warned ? String(next.warned) : '' });
  await browser.action.setBadgeBackgroundColor({ color: '#dc2626' });
  return next;
}
```

### 4.11. `src/entrypoints/background.ts`
```ts
import { ApiError, getHealth, postAnalyze, postFeedback } from '@/lib/api';
import { cacheGet, cacheSet } from '@/lib/cache';
import { RATE_LIMIT_PAUSE_MS, RETRY_DELAY_MS } from '@/lib/constants';
import type { AnalyzeReply, ExtMessage, FeedbackReply, HealthReply } from '@/lib/messages';
import { getSettings } from '@/lib/settings';
import { bumpStats } from '@/lib/stats';
import type { AnalyzeRequest, AnalyzeResponse } from '@/lib/types';

let pausedUntil = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function analyzeWithRetry(serverUrl: string, payload: AnalyzeRequest): Promise<AnalyzeResponse> {
  try {
    return await postAnalyze(serverUrl, payload);
  } catch (e) {
    const status = e instanceof ApiError ? e.status : 0;
    const retryable = status === 0 || status >= 500;
    if (!retryable) throw e;
    await sleep(RETRY_DELAY_MS);
    return postAnalyze(serverUrl, payload);
  }
}

async function handleAnalyze(msg: Extract<ExtMessage, { type: 'ANALYZE' }>): Promise<AnalyzeReply> {
  if (Date.now() < pausedUntil) return { ok: false, error: 'RATE_LIMITED', status: 429 };
  const cached = await cacheGet(msg.cacheKey);
  if (cached) return { ok: true, result: cached, cached: true };

  const { serverUrl } = await getSettings();
  try {
    const result = await analyzeWithRetry(serverUrl, msg.payload);
    await cacheSet(msg.cacheKey, result);
    await bumpStats(result.risk_level !== 'safe');
    return { ok: true, result, cached: false };
  } catch (e) {
    const status = e instanceof ApiError ? e.status : 0;
    if (status === 429) pausedUntil = Date.now() + RATE_LIMIT_PAUSE_MS;
    console.warn('[ScamShield] analyze failed', status); // không log nội dung
    return { ok: false, error: e instanceof Error ? e.message : String(e), status };
  }
}

async function handleHealth(): Promise<HealthReply> {
  try {
    const { serverUrl } = await getSettings();
    return { ok: true, health: await getHealth(serverUrl) };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

async function handleFeedback(msg: Extract<ExtMessage, { type: 'FEEDBACK' }>): Promise<FeedbackReply> {
  try {
    const { serverUrl } = await getSettings();
    await postFeedback(serverUrl, msg.payload);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') void browser.runtime.openOptionsPage(); // màn hình đồng ý quyền riêng tư
  });

  browser.runtime.onMessage.addListener((msg: ExtMessage, _sender, sendResponse) => {
    const run = (): Promise<unknown> => {
      switch (msg.type) {
        case 'ANALYZE': return handleAnalyze(msg);
        case 'FEEDBACK': return handleFeedback(msg);
        case 'HEALTH': return handleHealth();
      }
    };
    run().then(sendResponse).catch((e) => sendResponse({ ok: false, error: String(e), status: 0 }));
    return true; // giữ kênh mở cho phản hồi bất đồng bộ
  });
});
```

### 4.12. `src/entrypoints/content.ts`
```ts
import { pickAdapter } from '@/content/adapters';
import { startObserver } from '@/content/observer';
import { processMessage } from '@/content/pipeline';
import { PLATFORM_MATCHES } from '@/lib/constants';
import { getSettings, onSettingsChanged } from '@/lib/settings';

export default defineContentScript({
  matches: PLATFORM_MATCHES,
  runAt: 'document_idle',
  async main(ctx) {
    const adapter = pickAdapter(window.location);
    if (!adapter) return;

    let settings = await getSettings();
    onSettingsChanged((s) => (settings = s));

    startObserver(adapter, ctx, {
      isActive: () => settings.consentGiven && settings.enabled && settings.platforms[adapter.platform],
      includeOwn: () => settings.scanOwnMessages,
      onMessages: (msgs) => msgs.forEach((m) => void processMessage(m, () => settings, adapter)),
    });
  },
});
```

### 4.13. `src/content/adapters/types.ts`, `utils.ts`, `index.ts`
```ts
// types.ts
import type { NormalizedMessage, Platform } from '@/lib/types';

export interface PlatformAdapter {
  platform: Platform;
  matches(loc: Location): boolean;
  getMessageContainer(): HTMLElement | null;
  findMessageElements(root: Node): HTMLElement[];
  parse(el: HTMLElement): NormalizedMessage | null;
  getBadgeAnchor(el: HTMLElement): HTMLElement;
}
```
```ts
// utils.ts
import { MIN_IMAGE_SIDE } from '@/lib/constants';
import { extractLinks } from '@/content/extract/links';
import { textOf } from '@/lib/text';
import { sha256Sync } from './hashSync';
import type { ImageRef, NormalizedMessage, Platform } from '@/lib/types';

/** Trả về các phần tử khớp selector trong root (gồm cả root nếu nó khớp). */
export function collect(root: Node, selector: string): HTMLElement[] {
  if (!(root instanceof HTMLElement)) return [];
  const out = root.matches(selector) ? [root] : [];
  root.querySelectorAll<HTMLElement>(selector).forEach((el) => out.push(el));
  return out;
}

/** Lấy text sau khi bỏ các phần tử phụ (giờ gửi, reaction…). */
export function cleanText(el: Element | null, removeSelectors: string[] = []): string {
  if (!el) return '';
  if (!removeSelectors.length) return textOf(el);
  const clone = el.cloneNode(true) as HTMLElement;
  clone.querySelectorAll(removeSelectors.join(',')).forEach((n) => n.remove());
  return clone.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

export function collectImages(el: Element, selector: string): ImageRef[] {
  return [...el.querySelectorAll<HTMLImageElement>(selector)]
    .filter((img) => (img.naturalWidth || img.width) >= MIN_IMAGE_SIDE && (img.naturalHeight || img.height) >= MIN_IMAGE_SIDE)
    .map((img) => ({ src: img.currentSrc || img.src, el: img }));
}

export function buildMessage(
  platform: Platform, el: HTMLElement, id: string | null, text: string, isIncoming: boolean, images: ImageRef[],
): NormalizedMessage | null {
  const links = extractLinks(el, text);
  if (!text && !links.length && !images.length) return null;
  return { id: id || sha256Sync(`${platform}|${text}|${links.join(',')}`), platform, isIncoming, text, links, images, element: el };
}
```
```ts
// hashSync.ts — hash nhanh không bảo mật (FNV-1a), chỉ dùng làm ID khi DOM không có ID
export function sha256Sync(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}
```
```ts
// index.ts
import { discordAdapter } from './discord';
import { messengerAdapter } from './messenger';
import { telegramAdapter } from './telegram';
import type { PlatformAdapter } from './types';
import { zaloAdapter } from './zalo';

const ADAPTERS: PlatformAdapter[] = [discordAdapter, telegramAdapter, zaloAdapter, messengerAdapter];

export function pickAdapter(loc: Location): PlatformAdapter | null {
  return ADAPTERS.find((a) => a.matches(loc)) ?? null;
}
```
> Thêm `hashSync.ts` vào `src/content/adapters/` (không có trong cây ở mục 2 vì là tiện ích nhỏ).

### 4.14. `src/content/adapters/discord.ts` (P0 — làm đầu tiên)
```ts
import { cleanText, collect, collectImages, buildMessage } from './utils';
import type { PlatformAdapter } from './types';

// VERIFY: kiểm tra trên discord.com — ngày: ____ — người: ____
const SELECTORS = {
  container: 'ol[data-list-id="chat-messages"]',
  message: 'li[id^="chat-messages-"]',
  content: '[id^="message-content-"]',
  username: '[id^="message-username-"]',
  image: 'img[src*="/attachments/"]',
  selfName: 'section[aria-label] [class*="panelTitleContainer"]', // VERIFY: tên tài khoản ở góc dưới trái
  removeFromContent: ['[class*="timestamp"]', '[class*="edited"]'],
};

let selfNameCache: string | null = null;
function selfName(): string | null {
  if (selfNameCache) return selfNameCache;
  selfNameCache = document.querySelector(SELECTORS.selfName)?.textContent?.trim() || null;
  return selfNameCache;
}

/** Tin liên tiếp của cùng người không có header tên → đi ngược lên tìm tên gần nhất. */
function authorOf(li: Element): string {
  let cur: Element | null = li;
  for (let i = 0; cur && i < 50; i++, cur = cur.previousElementSibling) {
    const u = cur.querySelector(SELECTORS.username);
    if (u) return u.textContent?.trim() ?? '';
  }
  return '';
}

export const discordAdapter: PlatformAdapter = {
  platform: 'discord',
  matches: (loc) => loc.hostname === 'discord.com' && loc.pathname.startsWith('/channels'),
  getMessageContainer: () => document.querySelector<HTMLElement>(SELECTORS.container),
  findMessageElements: (root) => collect(root, SELECTORS.message),
  parse(el) {
    const text = cleanText(el.querySelector(SELECTORS.content), SELECTORS.removeFromContent);
    const me = selfName();
    const isIncoming = !me || authorOf(el) !== me; // không xác định được thì coi là tin đến
    return buildMessage('discord', el, el.id, text, isIncoming, collectImages(el, SELECTORS.image));
  },
  getBadgeAnchor: (el) => el.querySelector<HTMLElement>(SELECTORS.content) ?? el,
};
```

### 4.15. `src/content/adapters/telegram.ts` (P0 — hỗ trợ Web K và Web A)
```ts
import { buildMessage, cleanText, collect, collectImages } from './utils';
import type { PlatformAdapter } from './types';

// VERIFY: kiểm tra trên web.telegram.org/k và /a — ngày: ____ — người: ____
const K = {
  container: '.bubbles-inner',
  message: '.bubble[data-mid]',
  text: '.message',
  image: 'img.media-photo',
  remove: ['.time', '.time-inner', '.reactions', '.name'],
};
const A = {
  container: '.MessageList',
  message: '.Message[data-message-id]',
  text: '.text-content',
  image: '.media-inner img, img.full-media',
  remove: ['.MessageMeta', '.Reactions'],
};
const isA = () => location.pathname.startsWith('/a');
const S = () => (isA() ? A : K);

export const telegramAdapter: PlatformAdapter = {
  platform: 'telegram',
  matches: (loc) => loc.hostname === 'web.telegram.org',
  getMessageContainer: () => document.querySelector<HTMLElement>(S().container),
  findMessageElements: (root) => collect(root, S().message),
  parse(el) {
    const s = S();
    const text = cleanText(el.querySelector(s.text), s.remove);
    const isIncoming = isA() ? !el.classList.contains('own') : el.classList.contains('is-in');
    const id = el.getAttribute(isA() ? 'data-message-id' : 'data-mid');
    return buildMessage('telegram', el, id, text, isIncoming, collectImages(el, s.image));
  },
  getBadgeAnchor: (el) => el.querySelector<HTMLElement>(S().text) ?? el,
};
```

### 4.16. `src/content/adapters/zalo.ts` (P1)
```ts
import { buildMessage, cleanText, collect, collectImages } from './utils';
import type { PlatformAdapter } from './types';

// VERIFY: TOÀN BỘ selector dưới đây là GIẢ ĐỊNH. Mở chat.zalo.me, DevTools → chọn bong bóng tin,
// ghi fixture vào tests/fixtures/zalo.html rồi sửa lại. Ngày: ____ — người: ____
const SELECTORS = {
  container: '#messageViewScroll, [id*="messageView"]',
  message: '[data-component="message-content-view"], .chat-message',
  text: '[data-component="text-container"], .text',
  outgoingAncestor: '.me, [class*="--me"]',
  image: 'img[src^="blob:"], img[src*="zdn.vn"]',
  idAttrs: ['data-id', 'data-qid', 'id'],
};

export const zaloAdapter: PlatformAdapter = {
  platform: 'zalo',
  matches: (loc) => loc.hostname === 'chat.zalo.me',
  getMessageContainer: () => document.querySelector<HTMLElement>(SELECTORS.container),
  findMessageElements: (root) => collect(root, SELECTORS.message),
  parse(el) {
    const text = cleanText(el.querySelector(SELECTORS.text) ?? el);
    const isIncoming = !el.closest(SELECTORS.outgoingAncestor);
    const id = SELECTORS.idAttrs.map((a) => el.getAttribute(a)).find(Boolean) ?? null;
    return buildMessage('zalo', el, id, text, isIncoming, collectImages(el, SELECTORS.image));
  },
  getBadgeAnchor: (el) => el,
};
```

### 4.17. `src/content/adapters/messenger.ts` (P1 — DOM kém ổn định nhất)
```ts
import { buildMessage, collect, collectImages } from './utils';
import type { PlatformAdapter } from './types';

// VERIFY: kiểm tra trên messenger.com và facebook.com/messages — ngày: ____ — người: ____
// Không dùng class (bị mã hoá). Dựa vào role/aria/dir.
const SELECTORS = {
  container: '[role="main"] [role="grid"], [role="main"]',
  message: '[role="row"]',
  text: 'div[dir="auto"]',
  image: 'img[src*="fbcdn.net"]',
  outgoingLabels: ['Bạn đã gửi', 'You sent'],
};

function container(): HTMLElement | null {
  return document.querySelector<HTMLElement>(SELECTORS.container);
}

/** Bong bóng tin đi nằm lệch phải trong vùng chat. */
function isOutgoing(row: HTMLElement): boolean {
  const label = row.getAttribute('aria-label') ?? row.textContent ?? '';
  if (SELECTORS.outgoingLabels.some((l) => label.includes(l))) return true;
  const bubble = row.querySelector<HTMLElement>(SELECTORS.text);
  const c = container();
  if (!bubble || !c) return false;
  const b = bubble.getBoundingClientRect();
  const r = c.getBoundingClientRect();
  return r.width > 0 && b.left > r.left + r.width * 0.45;
}

export const messengerAdapter: PlatformAdapter = {
  platform: 'messenger',
  matches: (loc) =>
    loc.hostname === 'www.messenger.com' ||
    (loc.hostname === 'www.facebook.com' && loc.pathname.startsWith('/messages')),
  getMessageContainer: container,
  findMessageElements: (root) => collect(root, SELECTORS.message),
  parse(row) {
    const parts = [...row.querySelectorAll<HTMLElement>(SELECTORS.text)].map((n) => n.textContent?.trim() ?? '');
    const text = [...new Set(parts.filter(Boolean))].join('\n');
    return buildMessage('messenger', row, null, text, !isOutgoing(row), collectImages(row, SELECTORS.image));
  },
  getBadgeAnchor: (row) => row.querySelector<HTMLElement>(SELECTORS.text)?.parentElement ?? row,
};
```

### 4.18. `src/content/observer.ts`
```ts
import type { ContentScriptContext } from 'wxt/utils/content-script-context'; // VERIFY: đường import theo phiên bản WXT
import { CONTAINER_MAX_RETRIES, CONTAINER_RETRY_MS, DEBOUNCE_MS, INITIAL_SCAN_LIMIT } from '@/lib/constants';
import type { NormalizedMessage } from '@/lib/types';
import type { PlatformAdapter } from './adapters/types';

interface ObserverHooks {
  isActive(): boolean;
  includeOwn(): boolean;
  onMessages(msgs: NormalizedMessage[]): void;
}

export function startObserver(adapter: PlatformAdapter, ctx: ContentScriptContext, hooks: ObserverHooks): void {
  let observer: MutationObserver | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retryId: number | undefined;
  const pending = new Set<HTMLElement>();

  const flush = () => {
    const els = [...pending];
    pending.clear();
    if (!hooks.isActive()) return;
    const msgs: NormalizedMessage[] = [];
    for (const el of els) {
      if (el.dataset.scamshieldChecked) continue;
      el.dataset.scamshieldChecked = '1';
      const m = adapter.parse(el);
      if (m && (m.isIncoming || hooks.includeOwn())) msgs.push(m);
    }
    if (msgs.length) hooks.onMessages(msgs);
  };

  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(flush, DEBOUNCE_MS);
  };

  const attach = () => {
    observer?.disconnect();
    if (retryId) clearInterval(retryId);
    let tries = 0;
    retryId = ctx.setInterval(() => {
      const c = adapter.getMessageContainer();
      if (!c) {
        if (++tries >= CONTAINER_MAX_RETRIES) clearInterval(retryId);
        return;
      }
      clearInterval(retryId);
      adapter.findMessageElements(c).slice(-INITIAL_SCAN_LIMIT).forEach((el) => pending.add(el));
      schedule();
      observer = new MutationObserver((mutations) => {
        for (const m of mutations) m.addedNodes.forEach((n) => adapter.findMessageElements(n).forEach((el) => pending.add(el)));
        if (pending.size) schedule();
      });
      observer.observe(c, { childList: true, subtree: true });
    }, CONTAINER_RETRY_MS);
  };

  attach();
  ctx.addEventListener(window, 'wxt:locationchange', attach); // SPA đổi cuộc trò chuyện
  ctx.onInvalidated(() => observer?.disconnect());
}
```

### 4.19. `src/content/pipeline.ts`
```ts
import { MAX_TEXT_LENGTH, MIN_TEXT_LENGTH_ALL_MODE, CLIENT_VERSION } from '@/lib/constants';
import { sha256 } from '@/lib/hash';
import type { AnalyzeReply, ExtMessage } from '@/lib/messages';
import type { Settings } from '@/lib/settings';
import type { AnalyzeRequest, NormalizedMessage } from '@/lib/types';
import type { PlatformAdapter } from './adapters/types';
import { encodeImages } from './extract/images';
import { prefilter } from './prefilter/rules';
import { renderBadge, type BadgeView } from './ui/badge';
import { guardLinks, highlightDanger } from './ui/linkGuard';

export async function processMessage(m: NormalizedMessage, getSettings: () => Settings, adapter: PlatformAdapter) {
  const settings = getSettings();
  const anchor = adapter.getBadgeAnchor(m.element);
  const pf = prefilter(m.text, m.links.length > 0, m.images.length > 0);

  const skip =
    settings.mode === 'prefilter' ? !pf.shouldSend : m.text.length < MIN_TEXT_LENGTH_ALL_MODE && !m.links.length && !m.images.length;
  if (skip) {
    if (settings.showSafeBadge) renderBadge(anchor, { level: 'safe' }, m, getSettings);
    return;
  }

  const badge = renderBadge(anchor, { level: 'loading' }, m, getSettings);
  const images = settings.analyzeImages ? await encodeImages(m.images) : [];
  const payload: AnalyzeRequest = {
    platform: m.platform,
    text: m.text.slice(0, MAX_TEXT_LENGTH),
    links: m.links,
    images,
    lang: 'vi',
    client: { version: CLIENT_VERSION, mode: settings.mode, prefilter_score: pf.score },
  };
  const cacheKey = await sha256(`${payload.text}|${payload.links.join(',')}|${images.map((i) => i.data.length + i.data.slice(0, 64)).join(',')}`);

  const reply = (await browser.runtime.sendMessage({ type: 'ANALYZE', payload, cacheKey } satisfies ExtMessage)) as AnalyzeReply;
  if (!reply?.ok) {
    badge.update({ level: 'unknown' });
    return;
  }

  const r = reply.result;
  const view: BadgeView = {
    level: r.risk_level,
    score: r.risk_score,
    category: r.category,
    reasons: r.reasons,
    advice: r.advice,
    requestId: r.request_id,
    contentHash: cacheKey,
    flaggedUrls: r.url_analysis.filter((u) => u.risk_level !== 'safe').map((u) => u.url),
  };
  if (r.risk_level === 'safe' && !settings.showSafeBadge) {
    badge.remove();
    return;
  }
  badge.update(view);
  if (r.risk_level === 'dangerous') highlightDanger(m.element);
  if (view.flaggedUrls?.length) guardLinks(m.element, view.flaggedUrls);
}
```

### 4.20. `src/content/extract/links.ts`
```ts
import { MAX_LINKS } from '@/lib/constants';

// Bắt cả link không có http (vd. abc.xyz/login). Bỏ qua phần sau @ (email).
const URL_RE = /(?<![@\w])((?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:\/[^\s<>"'`]*)?)/gi;
const WRAPPER_HOSTS = /(^|\.)(l\.facebook\.com|l\.messenger\.com|lm\.facebook\.com)$/i;

export function unwrap(url: string): string {
  try {
    const u = new URL(url);
    if (WRAPPER_HOSTS.test(u.hostname)) return u.searchParams.get('u') ?? url;
    return url;
  } catch {
    return url;
  }
}

export function normalizeUrl(raw: string): string | null {
  let s = raw.trim().replace(/[).,;:!?\]}>]+$/, '');
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(unwrap(s));
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function extractLinks(el: Element, text: string): string[] {
  const set = new Set<string>();
  el.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((a) => {
    const n = normalizeUrl(a.href);
    if (n) set.add(n);
  });
  for (const m of text.matchAll(URL_RE)) {
    const n = m[1] ? normalizeUrl(m[1]) : null;
    if (n) set.add(n);
  }
  return [...set].slice(0, MAX_LINKS);
}
```

### 4.21. `src/content/extract/images.ts`
```ts
import { IMAGE_MAX_BYTES, IMAGE_MAX_EDGE, IMAGE_QUALITY, MAX_IMAGES } from '@/lib/constants';
import type { ImagePayload, ImageRef } from '@/lib/types';

async function encodeOne(ref: ImageRef): Promise<ImagePayload | null> {
  const img = ref.el;
  if (!img.complete) await img.decode().catch(() => undefined);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) return null;
  const scale = Math.min(1, IMAGE_MAX_EDGE / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  try {
    const dataUrl = canvas.toDataURL('image/jpeg', IMAGE_QUALITY);
    const data = dataUrl.slice(dataUrl.indexOf(',') + 1);
    if (data.length * 0.75 > IMAGE_MAX_BYTES) return null;
    return { data, mime: 'image/jpeg' };
  } catch {
    // Canvas bị "tainted" do ảnh khác origin không có CORS. TODO(P1): fetch qua service worker.
    return null;
  }
}

export async function encodeImages(refs: ImageRef[]): Promise<ImagePayload[]> {
  const out: ImagePayload[] = [];
  for (const r of refs.slice(0, MAX_IMAGES)) {
    const p = await encodeOne(r);
    if (p) out.push(p);
  }
  return out;
}
```

### 4.22. `src/content/prefilter/keywords.vi.json`
```json
{
  "groups": {
    "money": {
      "weight": 0.2,
      "keywords": ["chuyển khoản", "ck", "stk", "số tài khoản", "nạp tiền", "chuyển tiền", "phí", "đặt cọc", "cọc"]
    },
    "urgency": {
      "weight": 0.2,
      "keywords": ["gấp", "ngay lập tức", "trong 24h", "trong 24 giờ", "khóa tài khoản", "bị phạt", "lệnh bắt", "triệu tập", "hết hạn"]
    },
    "impersonation": {
      "weight": 0.2,
      "keywords": ["công an", "viện kiểm sát", "tòa án", "cục thuế", "bảo hiểm xã hội", "điện lực", "ngân hàng", "vietcombank", "bidv", "agribank", "techcombank", "vietinbank", "mbbank", "vpbank", "tpbank", "acb", "sacombank", "momo", "zalopay", "shopee", "lazada", "tiki", "giao hàng", "shipper"]
    },
    "reward_job": {
      "weight": 0.2,
      "keywords": ["trúng thưởng", "quà tặng", "tri ân", "ctv", "cộng tác viên", "việc nhẹ lương cao", "hoa hồng", "làm nhiệm vụ", "đầu tư", "lợi nhuận", "lãi suất", "giải ngân"]
    },
    "sensitive": {
      "weight": 0.3,
      "keywords": ["otp", "mã xác nhận", "mã xác thực", "mật khẩu", "mã pin", "cccd", "căn cước", "chứng minh nhân dân"]
    },
    "borrow": {
      "weight": 0.2,
      "keywords": ["cho mình mượn", "cho em mượn", "cho chị mượn", "cho anh mượn", "vay tạm", "chuyển giúp", "ck giúp", "ck hộ"]
    }
  }
}
```

### 4.23. `src/content/prefilter/rules.ts`
```ts
import { PREFILTER_THRESHOLD } from '@/lib/constants';
import { normalizeForMatch } from '@/lib/text';
import KEYWORDS from './keywords.vi.json';

export interface PrefilterResult {
  score: number;
  hits: string[];
  shouldSend: boolean;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
const toRegex = (kw: string) => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(normalizeForMatch(kw))}(?=$|[^\\p{L}\\p{N}])`, 'u');

const GROUPS = Object.entries(KEYWORDS.groups).map(([name, g]) => ({
  name,
  weight: g.weight,
  patterns: g.keywords.map(toRegex),
}));

const MONEY_RE = /\d+([.,]\d+)*\s?(k|tr|trieu|cu|d|dong|vnd|usd)(?=$|[^\p{L}])/u;

export function prefilter(text: string, hasLinks: boolean, hasImages: boolean): PrefilterResult {
  const t = normalizeForMatch(text);
  const hits: string[] = [];
  let score = 0;
  for (const g of GROUPS) {
    if (g.patterns.some((p) => p.test(t))) {
      score += g.weight;
      hits.push(g.name);
    }
  }
  if (!hits.includes('money') && MONEY_RE.test(t)) {
    score += 0.2;
    hits.push('money');
  }
  if (hasLinks) { score += 0.3; hits.push('link'); }
  if (hasImages) { score += 0.3; hits.push('image'); }
  score = Math.min(1, Math.round(score * 100) / 100);
  return { score, hits, shouldSend: score >= PREFILTER_THRESHOLD || hasLinks || hasImages };
}
```

### 4.24. `src/content/ui/badge.css.ts`
```ts
export const BADGE_CSS = `
:host { all: initial; }
.badge { font: 600 12px/1.2 system-ui, sans-serif; border: 0; border-radius: 999px; padding: 2px 8px;
  cursor: pointer; display: inline-flex; gap: 4px; align-items: center; color: #fff; }
.safe { background: #16a34a; } .suspicious { background: #f59e0b; color: #111827; }
.dangerous { background: #dc2626; } .unknown, .loading { background: #9ca3af; }
.loading .icon { display: inline-block; animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.pop { position: absolute; z-index: 2147483647; top: 24px; left: 0; width: 320px; max-width: 80vw;
  background: #fff; color: #111827; border: 1px solid #e5e7eb; border-radius: 12px; padding: 12px;
  box-shadow: 0 10px 30px rgba(0,0,0,.15); font: 13px/1.45 system-ui, sans-serif; }
.pop h4 { margin: 0 0 6px; font-size: 14px; }
.pop ul { margin: 6px 0; padding-left: 18px; }
.pop .advice { background: #fef3c7; border-radius: 8px; padding: 8px; margin-top: 8px; }
.pop .actions { display: flex; gap: 8px; margin-top: 10px; }
.pop button { font: inherit; border: 1px solid #d1d5db; background: #f9fafb; border-radius: 8px; padding: 4px 10px; cursor: pointer; }
`;
```

### 4.25. `src/content/ui/badge.ts`
```ts
import { CATEGORY_LABEL } from '@/lib/constants';
import type { ExtMessage } from '@/lib/messages';
import type { Settings } from '@/lib/settings';
import type { NormalizedMessage, Reason, ViewLevel } from '@/lib/types';
import { BADGE_CSS } from './badge.css';

export interface BadgeView {
  level: ViewLevel;
  score?: number;
  category?: string;
  reasons?: Reason[];
  advice?: string;
  requestId?: string;
  contentHash?: string;
  flaggedUrls?: string[];
}

export interface BadgeHandle {
  update(v: BadgeView): void;
  remove(): void;
}

const LEVEL: Record<ViewLevel, { icon: string; label: string }> = {
  safe: { icon: '✓', label: 'An toàn' },
  suspicious: { icon: '⚠', label: 'Đáng ngờ' },
  dangerous: { icon: '⛔', label: 'Nguy hiểm — có thể là lừa đảo' },
  unknown: { icon: '?', label: 'Chưa kiểm tra được' },
  loading: { icon: '⏳', label: 'Đang kiểm tra…' },
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, cls?: string) {
  const n = document.createElement(tag);
  if (text) n.textContent = text; // KHÔNG dùng innerHTML với dữ liệu từ server
  if (cls) n.className = cls;
  return n;
}

export function renderBadge(anchor: HTMLElement, initial: BadgeView, msg: NormalizedMessage, getSettings: () => Settings): BadgeHandle {
  anchor.querySelector(':scope > .scamshield-host')?.remove();
  const host = el('span', undefined, 'scamshield-host');
  host.style.cssText = 'display:inline-block;position:relative;vertical-align:middle;margin-left:6px;';
  const root = host.attachShadow({ mode: 'open' });
  const style = el('style', BADGE_CSS);
  const button = el('button', undefined, 'badge');
  button.type = 'button';
  const pop = el('div', undefined, 'pop');
  pop.hidden = true;
  root.append(style, button, pop);
  anchor.appendChild(host);

  let view = initial;

  const renderPop = () => {
    pop.replaceChildren();
    const meta = LEVEL[view.level];
    pop.append(el('h4', `${meta.icon} ${meta.label}${view.score != null ? ` (${Math.round(view.score * 100)}%)` : ''}`));
    if (view.category && view.category !== 'none') pop.append(el('div', `Loại: ${CATEGORY_LABEL[view.category] ?? view.category}`));
    if (view.reasons?.length) {
      const ul = el('ul');
      view.reasons.slice(0, 4).forEach((r) => ul.append(el('li', r.message)));
      pop.append(ul);
    }
    if (view.advice) pop.append(el('div', view.advice, 'advice'));
    const actions = el('div', undefined, 'actions');
    const report = el('button', 'Báo sai');
    report.addEventListener('click', () => {
      const s = getSettings();
      const payload: ExtMessage = {
        type: 'FEEDBACK',
        payload: {
          request_id: view.requestId ?? null,
          user_label: view.level === 'dangerous' || view.level === 'suspicious' ? 'not_scam' : 'scam',
          predicted_level: view.level === 'safe' || view.level === 'suspicious' || view.level === 'dangerous' ? view.level : null,
          content_hash: view.contentHash ?? '',
          text: s.feedbackIncludeText ? msg.text : null,
          platform: msg.platform,
        },
      };
      void browser.runtime.sendMessage(payload);
      report.textContent = 'Đã gửi, cảm ơn bạn!';
      report.disabled = true;
    });
    const hide = el('button', 'Ẩn cảnh báo');
    hide.addEventListener('click', () => host.remove());
    actions.append(report, hide);
    pop.append(actions);
  };

  const render = () => {
    const meta = LEVEL[view.level];
    button.className = `badge ${view.level}`;
    button.replaceChildren(el('span', meta.icon, 'icon'), el('span', meta.label));
    button.setAttribute('aria-label', `ScamShield: ${meta.label}`);
    if (!pop.hidden) renderPop();
  };

  button.addEventListener('click', (e) => {
    e.stopPropagation();
    if (view.level === 'loading') return;
    pop.hidden = !pop.hidden;
    if (!pop.hidden) renderPop();
  });

  render();
  return {
    update(v) { view = v; render(); },
    remove() { host.remove(); },
  };
}
```

### 4.26. `src/content/ui/linkGuard.ts`
```ts
import { normalizeUrl } from '@/content/extract/links';

export function highlightDanger(el: HTMLElement): void {
  el.style.outline = '2px solid #dc2626';
  el.style.outlineOffset = '2px';
  el.style.borderRadius = '8px';
}

/** Chặn click vào link bị gắn cờ, yêu cầu xác nhận. */
export function guardLinks(el: HTMLElement, flaggedUrls: string[]): void {
  const flagged = new Set(flaggedUrls.map((u) => normalizeUrl(u)).filter(Boolean));
  el.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((a) => {
    if (a.dataset.scamshieldGuarded || !flagged.has(normalizeUrl(a.href))) return;
    a.dataset.scamshieldGuarded = '1';
    a.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        // TODO(P1): thay confirm() bằng hộp thoại tự vẽ trong Shadow DOM cho đẹp hơn
        if (window.confirm('ScamShield: Link này có dấu hiệu lừa đảo. Bạn vẫn muốn mở?')) {
          window.open(a.href, '_blank', 'noopener,noreferrer');
        }
      },
      { capture: true },
    );
  });
}
```

### 4.27. Popup (`src/entrypoints/popup/`)
```html
<!-- index.html -->
<!doctype html>
<html lang="vi">
  <head><meta charset="UTF-8" /><title>ScamShield</title></head>
  <body><div id="root"></div><script type="module" src="./main.tsx"></script></body>
</html>
```
```tsx
// main.tsx (dùng chung cấu trúc cho options/main.tsx)
import React from 'react';
import ReactDOM from 'react-dom/client';
import '@/assets/tailwind.css';
import App from './App';

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
```
```tsx
// App.tsx
import { useEffect, useState } from 'react';
import type { HealthReply } from '@/lib/messages';
import { getSettings, saveSettings, type Settings } from '@/lib/settings';
import { getStats, type Stats } from '@/lib/stats';
import type { Platform } from '@/lib/types';

const PLATFORMS: { key: Platform; label: string }[] = [
  { key: 'zalo', label: 'Zalo' },
  { key: 'messenger', label: 'Messenger' },
  { key: 'telegram', label: 'Telegram' },
  { key: 'discord', label: 'Discord' },
];

export default function App() {
  const [s, setS] = useState<Settings | null>(null);
  const [stats, setStats] = useState<Stats>({ checked: 0, warned: 0 });
  const [online, setOnline] = useState<boolean | null>(null);

  useEffect(() => {
    void getSettings().then(setS);
    void getStats().then(setStats);
    void browser.runtime.sendMessage({ type: 'HEALTH' }).then((r: HealthReply) => setOnline(r.ok && r.health.model_loaded));
  }, []);

  if (!s) return null;
  const update = async (patch: Partial<Settings>) => setS(await saveSettings(patch));

  return (
    <main className="w-72 p-4 font-sans text-sm text-gray-900">
      <h1 className="text-base font-semibold">ScamShield</h1>
      {!s.consentGiven && (
        <button className="mt-3 w-full rounded-lg bg-amber-100 p-2 text-left" onClick={() => browser.runtime.openOptionsPage()}>
          Bạn cần đồng ý chính sách quyền riêng tư để bật bảo vệ →
        </button>
      )}
      <label className="mt-3 flex items-center justify-between">
        <span>Bật bảo vệ</span>
        <input type="checkbox" checked={s.enabled} onChange={(e) => update({ enabled: e.target.checked })} />
      </label>
      <div className="mt-3 space-y-1">
        {PLATFORMS.map((p) => (
          <label key={p.key} className="flex items-center justify-between">
            <span>{p.label}</span>
            <input type="checkbox" checked={s.platforms[p.key]} onChange={(e) => update({ platforms: { ...s.platforms, [p.key]: e.target.checked } })} />
          </label>
        ))}
      </div>
      <p className="mt-3 text-gray-600">Đã kiểm tra: {stats.checked} · Cảnh báo: {stats.warned}</p>
      <p className="mt-1">
        Máy chủ: {online === null ? 'đang kiểm tra…' : online ? '🟢 hoạt động' : '🔴 không kết nối được'}
      </p>
      <button className="mt-3 text-blue-600 underline" onClick={() => browser.runtime.openOptionsPage()}>Cài đặt chi tiết</button>
    </main>
  );
}
```

### 4.28. Options (`src/entrypoints/options/App.tsx`)
> `index.html` và `main.tsx` giống popup.
```tsx
import { useEffect, useState } from 'react';
import { getSettings, saveSettings, type Settings } from '@/lib/settings';

export default function App() {
  const [s, setS] = useState<Settings | null>(null);
  useEffect(() => void getSettings().then(setS), []);
  if (!s) return null;
  const update = async (patch: Partial<Settings>) => setS(await saveSettings(patch));

  return (
    <main className="mx-auto max-w-2xl p-8 font-sans text-gray-900">
      <h1 className="text-2xl font-semibold">ScamShield — Cài đặt</h1>

      <section className="mt-6 rounded-xl border p-5">
        <h2 className="text-lg font-semibold">Quyền riêng tư</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          <li>ScamShield đọc tin nhắn <b>người khác gửi cho bạn</b> trên các trang chat đã bật.</li>
          <li>Mặc định chỉ tin có dấu hiệu đáng ngờ, có link hoặc có ảnh mới được gửi lên máy chủ để phân tích.</li>
          <li>Không gửi tên, ảnh đại diện hay mã cuộc trò chuyện. Máy chủ <b>không lưu</b> nội dung tin nhắn.</li>
          <li>Bạn có thể tắt bất kỳ lúc nào.</li>
        </ul>
        <label className="mt-4 flex items-center gap-2">
          <input type="checkbox" checked={s.consentGiven} onChange={(e) => update({ consentGiven: e.target.checked })} />
          <span>Tôi đã đọc và đồng ý</span>
        </label>
      </section>

      <section className="mt-6 space-y-3 rounded-xl border p-5 text-sm">
        <h2 className="text-lg font-semibold">Phân tích</h2>
        <label className="flex items-center justify-between">
          <span>Chế độ</span>
          <select value={s.mode} onChange={(e) => update({ mode: e.target.value as Settings['mode'] })}>
            <option value="prefilter">Chỉ gửi tin đáng ngờ (khuyên dùng)</option>
            <option value="all">Kiểm tra mọi tin</option>
          </select>
        </label>
        <Toggle label="Phân tích hình ảnh" checked={s.analyzeImages} onChange={(v) => update({ analyzeImages: v })} />
        <Toggle label="Hiện nhãn xanh cho tin an toàn" checked={s.showSafeBadge} onChange={(v) => update({ showSafeBadge: v })} />
        <Toggle label="Quét cả tin nhắn của tôi" checked={s.scanOwnMessages} onChange={(v) => update({ scanOwnMessages: v })} />
        <Toggle label="Khi báo sai, gửi kèm nội dung tin để cải thiện model" checked={s.feedbackIncludeText} onChange={(v) => update({ feedbackIncludeText: v })} />
        <label className="block">
          <span>Địa chỉ máy chủ</span>
          <input className="mt-1 w-full rounded border p-2" value={s.serverUrl} onChange={(e) => update({ serverUrl: e.target.value.trim() })} />
        </label>
      </section>
    </main>
  );
}

function Toggle(p: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between">
      <span>{p.label}</span>
      <input type="checkbox" checked={p.checked} onChange={(e) => p.onChange(e.target.checked)} />
    </label>
  );
}
```
> Lưu ý: đổi `serverUrl` sang domain khác cần domain đó nằm trong `host_permissions` (4.2).

### 4.29. Test mẫu (`extension/tests/`)
```ts
// prefilter.test.ts
import { describe, expect, it } from 'vitest';
import { prefilter } from '@/content/prefilter/rules';

describe('prefilter', () => {
  it('bắt tin lừa đảo có dấu', () => {
    const r = prefilter('Bạn cung cấp mã OTP gấp để nhận quà tặng nhé', false, false);
    expect(r.shouldSend).toBe(true);
    expect(r.hits).toEqual(expect.arrayContaining(['sensitive', 'urgency', 'reward_job']));
  });
  it('bắt tin không dấu', () => {
    expect(prefilter('ck gap cho minh 2tr vao stk nay', false, false).shouldSend).toBe(true);
  });
  it('không gửi tin bình thường', () => {
    expect(prefilter('Chiều nay 5h đi ăn lẩu không mày', false, false).shouldSend).toBe(false);
  });
  it('không bắt "ck" nằm trong từ khác', () => {
    expect(prefilter('check giúp mình bài này', false, false).hits).not.toContain('money');
  });
  it('luôn gửi khi có link hoặc ảnh', () => {
    expect(prefilter('xem nè', true, false).shouldSend).toBe(true);
  });
});
```
```ts
// links.test.ts
import { describe, expect, it } from 'vitest';
import { extractLinks, normalizeUrl } from '@/content/extract/links';

describe('links', () => {
  it('thêm https cho link trần', () => {
    expect(normalizeUrl('abc.xyz/login')).toBe('https://abc.xyz/login');
  });
  it('giải mã link bọc của Facebook', () => {
    const wrapped = 'https://l.facebook.com/l.php?u=' + encodeURIComponent('http://evil.top/a');
    expect(normalizeUrl(wrapped)).toBe('http://evil.top/a');
  });
  it('bỏ dấu câu cuối và email', () => {
    const div = document.createElement('div');
    expect(extractLinks(div, 'Vào shopee-qua.xyz. Mail: a@gmail.com')).toEqual(['https://shopee-qua.xyz/']);
  });
});
```
```ts
// adapters/telegram.test.ts — mẫu test adapter bằng fixture
import { beforeEach, describe, expect, it } from 'vitest';
import { telegramAdapter } from '@/content/adapters/telegram';

const FIXTURE_K = `
<div class="bubbles-inner">
  <div class="bubble is-in" data-mid="101"><div class="message">Vào vietcornbank.top xác minh gấp<span class="time">10:01</span></div></div>
  <div class="bubble is-out" data-mid="102"><div class="message">ok</div></div>
</div>`;

describe('telegram adapter (Web K)', () => {
  beforeEach(() => {
    document.body.innerHTML = FIXTURE_K;
    window.history.pushState({}, '', '/k/');
  });
  it('parse tin đến, bỏ giờ gửi, lấy link', () => {
    const [incoming, outgoing] = telegramAdapter.findMessageElements(document.body);
    const m = telegramAdapter.parse(incoming!)!;
    expect(m.isIncoming).toBe(true);
    expect(m.text).toBe('Vào vietcornbank.top xác minh gấp');
    expect(m.links).toEqual(['https://vietcornbank.top/']);
    expect(telegramAdapter.parse(outgoing!)!.isIncoming).toBe(false);
  });
});
```

---

## 5. Server (`server/`)

### 5.1. `server/requirements.txt`, `requirements-ocr.txt`, `requirements-dev.txt`
```text
# requirements.txt — lõi (không gồm OCR để image nhẹ)
fastapi>=0.115
uvicorn[standard]>=0.30
pydantic>=2.7
pydantic-settings>=2.3
numpy>=1.26
onnxruntime>=1.18
transformers>=4.41        # chỉ dùng tokenizer, KHÔNG cần torch ở server
huggingface_hub>=0.23
scikit-learn==1.5.*       # PHẢI trùng phiên bản lúc train baseline (joblib)
joblib>=1.4
pyvi>=0.1.1               # tách từ cho PhoBERT
httpx>=0.27
tldextract>=5.1
python-whois>=0.9
rapidfuzz>=3.9
cachetools>=5.3
slowapi>=0.1.9
Pillow>=10.3
pyzbar>=0.1.9             # cần libzbar0 trong hệ điều hành
```
```text
# requirements-ocr.txt — cài 1 trong 2 (Paddle nhanh/chính xác hơn nhưng nặng)
paddleocr>=2.8
paddlepaddle>=2.6
# easyocr>=1.7            # phương án dự phòng (kéo theo torch CPU)
```
```text
# requirements-dev.txt
pytest>=8
pytest-asyncio>=0.23
ruff>=0.5
```

### 5.2. `server/pyproject.toml`
```toml
[tool.ruff]
line-length = 110
target-version = "py311"

[tool.ruff.lint]
select = ["E", "F", "I", "B", "UP", "S"]
ignore = ["S101"]   # cho phép assert trong test

[tool.pytest.ini_options]
testpaths = ["tests"]
pythonpath = ["."]
asyncio_mode = "auto"
```

### 5.3. `server/.env.example`
```bash
APP_ENV=dev
HF_MODEL_REPO=            # vd: <org>/phobert-scam-vi ; để trống = dùng baseline
HF_TOKEN=
MODEL_DIR=./models
BASELINE_PATH=./models/baseline.joblib
MAX_SEQ_LEN=256
OCR_ENABLED=true
OCR_LAZY=true
GSB_API_KEY=              # Google Safe Browsing v4 ; để trống = bỏ qua
WHOIS_ENABLED=true
NETWORK_CHECKS=true       # false = tắt mọi gọi mạng khi kiểm tra link (dùng cho test/offline)
RATE_LIMIT=60/minute
CLIENT_API_KEYS=          # vd: dev-key-123,demo-key ; để trống = không kiểm tra
CORS_ALLOW_ORIGINS=       # vd: chrome-extension://<EXTENSION_ID>
LOG_LEVEL=INFO
FEEDBACK_DIR=./feedback
```

### 5.4. `server/app/config.py`
```python
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: str = "dev"
    hf_model_repo: str = ""
    hf_token: str = ""
    model_dir: str = "./models"
    baseline_path: str = "./models/baseline.joblib"
    max_seq_len: int = 256
    ocr_enabled: bool = True
    ocr_lazy: bool = True
    gsb_api_key: str = ""
    whois_enabled: bool = True
    network_checks: bool = True
    rate_limit: str = "60/minute"
    client_api_keys: str = ""
    cors_allow_origins: str = ""
    log_level: str = "INFO"
    feedback_dir: str = "./feedback"
    max_body_bytes: int = 8 * 1024 * 1024

    @property
    def api_keys(self) -> set[str]:
        return {k.strip() for k in self.client_api_keys.split(",") if k.strip()}

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.cors_allow_origins.split(",") if o.strip()]

    @property
    def is_dev(self) -> bool:
        return self.app_env == "dev"


@lru_cache
def get_settings() -> Settings:
    return Settings()
```

### 5.5. `server/app/errors.py`
```python
import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded

log = logging.getLogger("scamshield")


class AppError(Exception):
    def __init__(self, status: int, code: str, message: str):
        self.status, self.code, self.message = status, code, message


def error_body(code: str, message: str) -> dict:
    return {"error": {"code": code, "message": message}}


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def _app_error(_: Request, exc: AppError):
        return JSONResponse(status_code=exc.status, content=error_body(exc.code, exc.message))

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError):
        # Không trả lại input (có thể chứa nội dung tin nhắn)
        fields = [".".join(str(p) for p in e["loc"]) for e in exc.errors()]
        return JSONResponse(status_code=422, content=error_body("VALIDATION_ERROR", f"Sai dữ liệu: {fields}"))

    @app.exception_handler(RateLimitExceeded)
    async def _rate(_: Request, __: RateLimitExceeded):
        return JSONResponse(status_code=429, content=error_body("RATE_LIMITED", "Quá nhiều yêu cầu, thử lại sau."))

    @app.exception_handler(Exception)
    async def _unhandled(_: Request, exc: Exception):
        log.exception("unhandled_error type=%s", type(exc).__name__)
        return JSONResponse(status_code=500, content=error_body("INTERNAL_ERROR", "Lỗi máy chủ."))
```

### 5.6. `server/app/schemas.py`
```python
from typing import Literal

from pydantic import BaseModel, Field

Platform = Literal["zalo", "messenger", "telegram", "discord", "unknown"]
RiskLevel = Literal["safe", "suspicious", "dangerous"]
Category = Literal[
    "none", "impersonation_bank", "impersonation_authority", "impersonation_delivery", "fake_job",
    "investment", "prize_scam", "loan_scam", "borrow_money", "phishing_account", "romance",
    "shopping", "other_scam",
]


class ImageIn(BaseModel):
    data: str = Field(max_length=2_800_000)  # base64 của ảnh ~2 MB
    mime: Literal["image/jpeg", "image/png", "image/webp"] = "image/jpeg"


class ClientInfo(BaseModel):
    version: str = "0.0.0"
    mode: Literal["prefilter", "all"] = "prefilter"
    prefilter_score: float | None = None


class AnalyzeRequest(BaseModel):
    platform: Platform = "unknown"
    text: str = Field(default="", max_length=5000)
    links: list[str] = Field(default_factory=list, max_length=5)
    images: list[ImageIn] = Field(default_factory=list, max_length=3)
    lang: str = "vi"
    client: ClientInfo = Field(default_factory=ClientInfo)


class Reason(BaseModel):
    code: str
    message: str
    weight: float


class TextAnalysis(BaseModel):
    scam_probability: float
    category: Category
    category_confidence: float


class UrlAnalysis(BaseModel):
    url: str
    final_url: str
    domain: str
    risk_level: RiskLevel
    risk_score: float
    flags: list[str]
    domain_age_days: int | None = None


class ImageAnalysis(BaseModel):
    index: int
    ocr_text: str = ""
    qr_payloads: list[str] = Field(default_factory=list)
    scam_probability: float = 0.0


class AnalyzeResponse(BaseModel):
    request_id: str
    risk_level: RiskLevel
    risk_score: float
    category: Category
    reasons: list[Reason]
    advice: str
    text_analysis: TextAnalysis | None
    url_analysis: list[UrlAnalysis]
    image_analysis: list[ImageAnalysis]
    model_version: str
    processing_ms: int


class UrlBatchRequest(BaseModel):
    urls: list[str] = Field(min_length=1, max_length=10)


class UrlBatchResponse(BaseModel):
    results: list[UrlAnalysis]


class FeedbackRequest(BaseModel):
    request_id: str | None = None
    user_label: Literal["scam", "not_scam"]
    predicted_level: RiskLevel | None = None
    content_hash: str = Field(default="", max_length=128)
    text: str | None = Field(default=None, max_length=5000)
    platform: Platform = "unknown"


class HealthResponse(BaseModel):
    status: str
    model_loaded: bool
    model_version: str
    ocr_loaded: bool
    uptime_s: int
```

### 5.7. `server/app/main.py`
```python
import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import Limiter
from slowapi.middleware import SlowAPIMiddleware
from slowapi.util import get_remote_address

from app.api import health, v1_analyze, v1_feedback
from app.config import get_settings
from app.errors import error_body, register_error_handlers
from app.services.resources import Resources

settings = get_settings()
logging.basicConfig(level=settings.log_level, format="%(asctime)s %(levelname)s %(name)s %(message)s")


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.started_at = time.time()
    app.state.resources = Resources.load(settings)
    yield
    await app.state.resources.aclose()


app = FastAPI(title="ScamShield API", version="0.1.0", lifespan=lifespan)

app.state.limiter = Limiter(key_func=get_remote_address, default_limits=[settings.rate_limit])
app.add_middleware(SlowAPIMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=r"(http://localhost(:\d+)?|chrome-extension://.*)" if settings.is_dev else None,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-Api-Key", "X-Client-Version"],
)


@app.middleware("http")
async def limit_body_size(request: Request, call_next):
    length = request.headers.get("content-length")
    if length and length.isdigit() and int(length) > settings.max_body_bytes:
        return JSONResponse(status_code=413, content=error_body("PAYLOAD_TOO_LARGE", "Dữ liệu gửi lên quá lớn."))
    return await call_next(request)


register_error_handlers(app)
app.include_router(health.router)
app.include_router(v1_analyze.router, prefix="/v1")
app.include_router(v1_feedback.router, prefix="/v1")
```

### 5.8. `server/app/deps.py`
```python
from fastapi import Header, Request

from app.config import get_settings
from app.errors import AppError
from app.services.resources import Resources


def get_resources(request: Request) -> Resources:
    return request.app.state.resources


async def require_api_key(x_api_key: str | None = Header(default=None)) -> None:
    keys = get_settings().api_keys
    if keys and x_api_key not in keys:
        raise AppError(401, "INVALID_API_KEY", "Thiếu hoặc sai API key.")
```

### 5.9. `server/app/api/health.py`, `v1_analyze.py`, `v1_feedback.py`
```python
# health.py
import time

from fastapi import APIRouter, Depends, Request

from app.deps import get_resources
from app.schemas import HealthResponse
from app.services.resources import Resources

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
async def health(request: Request, res: Resources = Depends(get_resources)) -> HealthResponse:
    return HealthResponse(
        status="ok",
        model_loaded=res.classifier.ready,
        model_version=res.classifier.version,
        ocr_loaded=res.ocr.loaded,
        uptime_s=int(time.time() - request.app.state.started_at),
    )
```
```python
# v1_analyze.py
from fastapi import APIRouter, Depends

from app.deps import get_resources, require_api_key
from app.errors import AppError
from app.schemas import AnalyzeRequest, AnalyzeResponse, UrlBatchRequest, UrlBatchResponse
from app.services.pipeline import run_pipeline
from app.services.resources import Resources

router = APIRouter(tags=["analyze"], dependencies=[Depends(require_api_key)])


@router.post("/analyze", response_model=AnalyzeResponse)
async def analyze(req: AnalyzeRequest, res: Resources = Depends(get_resources)) -> AnalyzeResponse:
    if not req.text.strip() and not req.links and not req.images:
        raise AppError(400, "EMPTY_INPUT", "Cần ít nhất một trong text, links hoặc images.")
    if req.text.strip() and not res.classifier.ready:
        raise AppError(503, "MODEL_NOT_READY", "Model chưa sẵn sàng.")
    return await run_pipeline(req, res)


@router.post("/analyze/url", response_model=UrlBatchResponse)
async def analyze_url(body: UrlBatchRequest, res: Resources = Depends(get_resources)) -> UrlBatchResponse:
    return UrlBatchResponse(results=await res.url_checker.check_many(body.urls))
```
```python
# v1_feedback.py
import json
from datetime import UTC, datetime
from pathlib import Path

from fastapi import APIRouter, Depends, Response

from app.config import get_settings
from app.deps import require_api_key
from app.schemas import FeedbackRequest

router = APIRouter(tags=["feedback"], dependencies=[Depends(require_api_key)])


@router.post("/feedback", status_code=204)
async def feedback(body: FeedbackRequest) -> Response:
    folder = Path(get_settings().feedback_dir)
    folder.mkdir(parents=True, exist_ok=True)
    now = datetime.now(UTC)
    record = {"ts": now.isoformat(), **body.model_dump()}  # text chỉ có khi người dùng cho phép
    with (folder / f"{now:%Y-%m-%d}.jsonl").open("a", encoding="utf-8") as f:
        f.write(json.dumps(record, ensure_ascii=False) + "\n")
    return Response(status_code=204)
```

### 5.10. `server/app/services/resources.py`
```python
from dataclasses import dataclass

from app.config import Settings
from app.services.ocr import OcrEngine
from app.services.text_classifier import TextClassifier
from app.services.url_checker import UrlChecker


@dataclass
class Resources:
    settings: Settings
    classifier: TextClassifier
    url_checker: UrlChecker
    ocr: OcrEngine

    @classmethod
    def load(cls, settings: Settings) -> "Resources":
        return cls(
            settings=settings,
            classifier=TextClassifier.load(settings),
            url_checker=UrlChecker(settings),
            ocr=OcrEngine(settings),
        )

    async def aclose(self) -> None:
        await self.url_checker.aclose()
```

### 5.11. `server/app/services/preprocess.py` (dùng chung với training)
```python
"""Tiền xử lý văn bản tiếng Việt. Bản DUY NHẤT — training import file này.
Đổi logic ở đây PHẢI tăng PREPROCESS_VERSION và huấn luyện lại model."""

import re
import unicodedata

PREPROCESS_VERSION = "1"

URL_RE = re.compile(
    r"(?:https?://|www\.)\S+"
    r"|\b(?:[a-z0-9-]+\.)+(?:com|vn|net|org|xyz|top|info|io|me|cc|vip|shop|online|site|link|click|icu|live|app|tk|ml)"
    r"(?:/\S*)?",
    re.IGNORECASE,
)
MONEY_RE = re.compile(
    r"\b\d+(?:[.,]\d+)*\s?(?:k|tr|triệu|trieu|củ|cu|đ|đồng|dong|vnd|vnđ|usd|\$)(?=\W|$)", re.IGNORECASE
)
PHONE_RE = re.compile(r"(?<!\d)(?:\+?84|0)(?:[\s.-]?\d){8,10}(?!\d)")
ACCOUNT_RE = re.compile(r"(?<!\d)\d{8,16}(?!\d)")
EMOJI_REPEAT_RE = re.compile(r"([\U0001F300-\U0001FAFF☀-➿])\1+")
SPACE_RE = re.compile(r"\s+")

TEENCODE = {
    "ko": "không", "k": "không", "hok": "không", "kh": "không", "khong": "không",
    "dc": "được", "đc": "được", "ck": "chuyển khoản", "stk": "số tài khoản", "tk": "tài khoản",
    "ae": "anh em", "j": "gì", "ntn": "như thế nào", "bn": "bao nhiêu", "mn": "mọi người",
    "sdt": "số điện thoại", "sđt": "số điện thoại", "cmnd": "chứng minh nhân dân",
    "cccd": "căn cước công dân", "ctv": "cộng tác viên", "nhe": "nhé", "vs": "với",
}
_TEEN_RE = re.compile(r"(?<!\w)(" + "|".join(map(re.escape, sorted(TEENCODE, key=len, reverse=True))) + r")(?!\w)")


def remove_diacritics(text: str) -> str:
    text = unicodedata.normalize("NFD", text)
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    return text.replace("đ", "d").replace("Đ", "D")


def mask_entities(text: str) -> str:
    text = URL_RE.sub(" urltoken ", text)
    text = MONEY_RE.sub(" moneytoken ", text)
    text = PHONE_RE.sub(" phonetoken ", text)
    return ACCOUNT_RE.sub(" accounttoken ", text)


def expand_teencode(text: str) -> str:
    return _TEEN_RE.sub(lambda m: TEENCODE[m.group(1)], text)


def segment_words(text: str) -> str:
    """Tách từ cho PhoBERT (nối từ ghép bằng '_')."""
    try:
        from pyvi import ViTokenizer

        return ViTokenizer.tokenize(text)
    except ImportError:  # pragma: no cover
        from underthesea import word_tokenize

        return word_tokenize(text, format="text")


def clean_text(text: str, segment: bool = False) -> str:
    text = unicodedata.normalize("NFC", text or "").lower()
    text = mask_entities(text)
    text = expand_teencode(text)
    text = EMOJI_REPEAT_RE.sub(r"\1", text)
    text = SPACE_RE.sub(" ", text).strip()
    return segment_words(text) if segment and text else text
```

### 5.12. `server/app/services/text_classifier.py`
```python
import json
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

import numpy as np

from app.config import Settings
from app.services.preprocess import clean_text

log = logging.getLogger("scamshield.model")


@dataclass
class TextResult:
    scam_probability: float
    category: str
    category_confidence: float


class Backend(Protocol):
    def predict(self, cleaned: str) -> TextResult: ...


def _softmax(x: np.ndarray) -> np.ndarray:
    e = np.exp(x - x.max())
    return e / e.sum()


class OnnxBackend:
    def __init__(self, model_dir: Path, max_len: int):
        import onnxruntime as ort
        from transformers import AutoTokenizer

        self.tokenizer = AutoTokenizer.from_pretrained(model_dir)
        onnx_file = model_dir / "model.int8.onnx"
        if not onnx_file.exists():
            onnx_file = model_dir / "model.onnx"
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 2
        self.session = ort.InferenceSession(str(onnx_file), opts, providers=["CPUExecutionProvider"])
        self.input_names = {i.name for i in self.session.get_inputs()}
        labels_file = model_dir / "labels.json"
        self.labels = json.loads(labels_file.read_text()) if labels_file.exists() else {}
        self.max_len = max_len

    def predict(self, cleaned: str) -> TextResult:
        enc = self.tokenizer(cleaned, truncation=True, max_length=self.max_len, return_tensors="np")
        feeds = {k: v.astype(np.int64) for k, v in enc.items() if k in self.input_names}
        outputs = self.session.run(None, feeds)
        scam = float(_softmax(outputs[0][0])[1])
        category, conf = ("none", 1 - scam)
        cat_labels = self.labels.get("category", [])
        if len(outputs) > 1 and cat_labels:  # model 2 đầu (P1)
            pc = _softmax(outputs[1][0])
            i = int(pc.argmax())
            category, conf = cat_labels[i], float(pc[i])
        elif scam >= 0.5:
            category, conf = "other_scam", 0.0  # để fusion lấy category từ luật
        return TextResult(scam, category, conf)


class BaselineBackend:
    def __init__(self, path: Path):
        import joblib

        self.pipe = joblib.load(path)

    def predict(self, cleaned: str) -> TextResult:
        scam = float(self.pipe.predict_proba([cleaned])[0][1])
        return TextResult(scam, "other_scam" if scam >= 0.5 else "none", 0.0)


class TextClassifier:
    def __init__(self, backend: Backend | None, version: str, segment: bool):
        self.backend, self.version, self.segment = backend, version, segment

    @property
    def ready(self) -> bool:
        return self.backend is not None

    @classmethod
    def load(cls, settings: Settings) -> "TextClassifier":
        model_dir = Path(settings.model_dir)
        try:
            if settings.hf_model_repo:
                from huggingface_hub import snapshot_download

                snapshot_download(settings.hf_model_repo, local_dir=model_dir, token=settings.hf_token or None)
            if (model_dir / "model.onnx").exists() or (model_dir / "model.int8.onnx").exists():
                cfg_file = model_dir / "preprocess_config.json"
                cfg = json.loads(cfg_file.read_text()) if cfg_file.exists() else {}
                version_file = model_dir / "model_version.txt"
                version = version_file.read_text().strip() if version_file.exists() else "onnx-unknown"
                log.info("loaded onnx model version=%s", version)
                return cls(OnnxBackend(model_dir, settings.max_seq_len), version, bool(cfg.get("segment")))
        except Exception:
            log.exception("onnx_load_failed — fallback to baseline")
        baseline = Path(settings.baseline_path)
        if baseline.exists():
            log.info("loaded baseline model")
            return cls(BaselineBackend(baseline), "tfidf-baseline-v1", False)
        log.warning("no text model available")
        return cls(None, "none", False)

    def predict(self, text: str) -> TextResult:
        if not self.backend or not text.strip():
            return TextResult(0.0, "none", 0.0)
        return self.backend.predict(clean_text(text, segment=self.segment))
```

### 5.13. `server/app/services/rules.py`
```python
import re
from dataclasses import dataclass

from app.services.preprocess import remove_diacritics


@dataclass(frozen=True)
class RuleHit:
    code: str
    message: str
    weight: float
    category: str | None = None


MONEY = re.compile(r"\d+(?:[.,]\d+)*\s?(?:k|tr|trieu|cu|d|dong|vnd|usd)\b")


def _has(t: str, words: tuple[str, ...]) -> bool:
    return any(re.search(rf"(?<!\w){re.escape(w)}(?!\w)", t) for w in words)


OTP = ("otp", "ma xac nhan", "ma xac thuc", "ma pin", "mat khau")
GIVE = ("gui", "cung cap", "doc", "nhap", "chup", "cho minh", "cho em", "bao lai")
FEE = ("phi", "coc", "dat coc", "nap", "nop", "dong tien")
RECEIVE = ("nhan", "rut", "kich hoat", "qua", "giai thuong", "giai ngan", "ho so", "mo khoa")
TRANSFER = ("chuyen khoan", "ck", "chuyen tien", "so tai khoan", "stk")
URGENT = ("gap", "ngay lap tuc", "trong 24h", "trong 24 gio", "khoa tai khoan", "bi phat", "lenh bat",
          "trieu tap", "het han", "lan cuoi")
AUTHORITY = ("cong an", "vien kiem sat", "toa an", "cuc thue", "bao hiem xa hoi", "dien luc", "canh sat")
AUTHORITY_CTX = ("hop tac", "khong duoc tiet lo", "dieu tra", "vu an", "rua tien", "ma tuy", "lam viec")
BANKS = ("ngan hang", "vietcombank", "bidv", "agribank", "techcombank", "vietinbank", "mbbank", "vpbank",
         "tpbank", "acb", "sacombank", "momo", "zalopay")
BANK_CTX = ("xac minh", "cap nhat", "khoa tai khoan", "dang nhap", "bi khoa", "het han")
DELIVERY = ("giao hang", "shipper", "don hang", "buu dien", "ghtk", "ghn", "viettel post")
DELIVERY_CTX = ("phi", "xac nhan dia chi", "thanh toan", "link")
JOB = ("ctv", "cong tac vien", "viec nhe luong cao", "lam nhiem vu", "tuyen dung online", "lam tai nha",
       "hoa hong")
PRIZE = ("trung thuong", "qua tang", "tri an", "giai thuong", "nhan qua", "may man")
INVEST = ("dau tu", "san giao dich", "coin", "forex", "tien ao", "lai suat cao", "cam ket loi nhuan", "x2", "x3")
PROFIT = ("loi nhuan", "lai", "lai suat", "hoa hong", "phan tram")
BORROW = ("cho minh muon", "cho em muon", "cho chi muon", "cho anh muon", "vay tam", "chuyen giup",
          "ck giup", "ck ho", "muon tam")
PAYBACK = ("toi tra", "mai tra", "gui lai", "tra lien", "gap")


def evaluate_rules(text: str, has_links: bool = False) -> list[RuleHit]:
    t = remove_diacritics((text or "").lower())
    money = bool(MONEY.search(t))
    hits: list[RuleHit] = []

    if _has(t, OTP) and _has(t, GIVE):
        hits.append(RuleHit("RULE_OTP_REQUEST", "Yêu cầu cung cấp mã OTP hoặc mật khẩu", 0.35, "phishing_account"))
    if _has(t, FEE) and _has(t, RECEIVE):
        hits.append(RuleHit("RULE_FEE_REQUEST", "Yêu cầu trả phí/đặt cọc để nhận quà hoặc tiền", 0.25))
    if _has(t, TRANSFER) and money:
        hits.append(RuleHit("RULE_MONEY_REQUEST", "Yêu cầu chuyển tiền", 0.15))
    if _has(t, URGENT):
        hits.append(RuleHit("RULE_URGENCY", "Tạo áp lực thời gian hoặc đe doạ", 0.1))
    if _has(t, AUTHORITY) and (money or _has(t, AUTHORITY_CTX)):
        hits.append(RuleHit("RULE_IMPERSONATION", "Có dấu hiệu giả danh cơ quan chức năng", 0.3,
                            "impersonation_authority"))
    if _has(t, BANKS) and (has_links or money or _has(t, OTP) or _has(t, BANK_CTX)):
        hits.append(RuleHit("RULE_IMPERSONATION", "Có dấu hiệu giả danh ngân hàng / ví điện tử", 0.25,
                            "impersonation_bank"))
    if _has(t, DELIVERY) and (has_links or _has(t, DELIVERY_CTX)):
        hits.append(RuleHit("RULE_IMPERSONATION", "Có dấu hiệu giả danh đơn vị giao hàng", 0.2,
                            "impersonation_delivery"))
    if _has(t, JOB) and (_has(t, FEE) or _has(t, PROFIT) or "%" in t):
        hits.append(RuleHit("RULE_JOB_OFFER", "Mời làm việc/nhiệm vụ online kèm nạp tiền hoặc hoa hồng", 0.25,
                            "fake_job"))
    if _has(t, PRIZE):
        hits.append(RuleHit("RULE_PRIZE", "Thông báo trúng thưởng / tặng quà", 0.15, "prize_scam"))
    if _has(t, INVEST) and (_has(t, PROFIT) or "%" in t):
        hits.append(RuleHit("RULE_INVESTMENT", "Mời đầu tư hứa hẹn lợi nhuận", 0.2, "investment"))
    if _has(t, BORROW) and (money or _has(t, PAYBACK)):
        hits.append(RuleHit("RULE_BORROW", "Hỏi mượn tiền gấp (cần xác minh người quen)", 0.2, "borrow_money"))
    return hits
```

### 5.14. `server/app/services/url_checker.py`
```python
import asyncio
import ipaddress
import json
import logging
import re
from datetime import datetime
from pathlib import Path
from urllib.parse import urljoin, urlsplit

import httpx
import tldextract
from cachetools import TTLCache
from rapidfuzz import fuzz

from app.config import Settings
from app.schemas import UrlAnalysis

log = logging.getLogger("scamshield.url")
DATA = Path(__file__).resolve().parent.parent / "data"
GSB_URL = "https://safebrowsing.googleapis.com/v4/threatMatches:find"

SCORES: dict[str, float] = {
    "BLACKLISTED": 1.0, "SAFE_BROWSING": 1.0, "TYPOSQUAT": 0.5, "PUNYCODE": 0.4, "IP_HOST": 0.4,
    "SHORTENER": 0.1, "SUSPICIOUS_TLD": 0.15, "NEW_DOMAIN": 0.25, "APK_DOWNLOAD": 0.5, "NO_HTTPS": 0.05,
    "MANY_SUBDOMAINS": 0.15, "INVALID_URL": 0.3,
}
SUSPICIOUS_TLDS = {"xyz", "top", "click", "icu", "vip", "cc", "tk", "ml", "ga", "cf", "gq", "buzz", "shop",
                   "online", "site", "live", "rest", "fun", "monster"}
PHISH_WORDS = ("login", "verify", "secure", "update", "xac-minh", "xacminh", "dang-nhap", "dangnhap",
               "confirm", "account", "khieu-nai", "nhan-qua")
DANGEROUS_EXT = (".apk", ".exe", ".scr", ".bat", ".msi", ".xapk")
HOMOGLYPHS = str.maketrans({"0": "o", "1": "l", "3": "e", "5": "s", "@": "a"})

_extract = tldextract.TLDExtract(suffix_list_urls=())  # dùng danh sách hậu tố đóng gói sẵn, không gọi mạng


def _lines(name: str) -> set[str]:
    path = DATA / name
    if not path.exists():
        return set()
    return {ln.strip().lower() for ln in path.read_text(encoding="utf-8").splitlines()
            if ln.strip() and not ln.startswith("#")}


def registered_domain(host: str) -> str:
    ext = _extract(host)
    return getattr(ext, "top_domain_under_public_suffix", None) or ext.registered_domain or host


def normalize_url(raw: str) -> str | None:
    s = (raw or "").strip()
    if not s:
        return None
    if not re.match(r"^https?://", s, re.I):
        s = "https://" + s
    parts = urlsplit(s)
    return s if parts.hostname and "." in parts.hostname else None


def level_of(score: float) -> str:
    return "dangerous" if score >= 0.6 else "suspicious" if score >= 0.3 else "safe"


class UrlChecker:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.brands: dict[str, list[str]] = json.loads((DATA / "brand_domains.json").read_text(encoding="utf-8"))
        self.official = {d for ds in self.brands.values() for d in ds}
        self.whitelist = _lines("whitelist_domains.txt") | self.official
        self.blacklist = _lines("blacklist_domains.txt")
        self.shorteners = _lines("shorteners.txt")
        self.http = httpx.AsyncClient(timeout=3.0, follow_redirects=False,
                                      headers={"User-Agent": "Mozilla/5.0 (ScamShield link check)"})
        self._age_cache: TTLCache[str, int | None] = TTLCache(maxsize=4096, ttl=86_400)

    async def aclose(self) -> None:
        await self.http.aclose()

    # ---------- Phần tĩnh (không gọi mạng) — viết test trước ----------
    def static_flags(self, url: str) -> tuple[dict[str, float], str]:
        parts = urlsplit(url)
        host = (parts.hostname or "").lower()
        domain = registered_domain(host)
        flags: dict[str, float] = {}

        if domain in self.blacklist or host in self.blacklist:
            flags["BLACKLISTED"] = SCORES["BLACKLISTED"]
        if domain in self.whitelist:
            flags["WHITELISTED"] = 0.0
            return flags, domain

        try:
            ipaddress.ip_address(host)
            flags["IP_HOST"] = SCORES["IP_HOST"]
        except ValueError:
            pass
        if "xn--" in host:
            flags["PUNYCODE"] = SCORES["PUNYCODE"]
        brand = self._typosquat_brand(host)
        if brand:
            flags[f"TYPOSQUAT:{brand}"] = SCORES["TYPOSQUAT"]
        tld = domain.rsplit(".", 1)[-1] if "." in domain else ""
        if tld in SUSPICIOUS_TLDS:
            flags["SUSPICIOUS_TLD"] = SCORES["SUSPICIOUS_TLD"]
        if parts.path.lower().endswith(DANGEROUS_EXT):
            flags["APK_DOWNLOAD"] = SCORES["APK_DOWNLOAD"]
        if parts.scheme == "http":
            flags["NO_HTTPS"] = SCORES["NO_HTTPS"]
        if host.count(".") >= 4 or any(w in url.lower() for w in PHISH_WORDS):
            flags["MANY_SUBDOMAINS"] = SCORES["MANY_SUBDOMAINS"]
        return flags, domain

    def _typosquat_brand(self, host: str) -> str | None:
        ext = _extract(host)
        label = f"{ext.subdomain}.{ext.domain}".strip(".").translate(HOMOGLYPHS).replace("rn", "m")
        tokens = [t for t in re.split(r"[.\-_]", label) if t]
        for brand in self.brands:
            if any(brand == t or (len(brand) >= 5 and brand in t) for t in tokens):
                return brand
            if len(brand) >= 5 and any(fuzz.ratio(brand, t) >= 85 for t in tokens):
                return brand
        return None

    # ---------- Phần gọi mạng ----------
    async def _is_public(self, host: str) -> bool:
        try:
            infos = await asyncio.get_running_loop().getaddrinfo(host, None)
        except OSError:
            return False
        return all(ipaddress.ip_address(i[4][0]).is_global for i in infos)

    async def _expand(self, url: str) -> str:
        """Mở link rút gọn an toàn: tối đa 5 bước, chặn IP nội bộ (chống SSRF), không chạy JS."""
        cur = url
        for _ in range(5):
            host = urlsplit(cur).hostname
            if not host or not await self._is_public(host):
                return cur
            try:
                r = await self.http.head(cur)
            except httpx.HTTPError:
                return cur
            loc = r.headers.get("location")
            if r.status_code in (301, 302, 303, 307, 308) and loc:
                cur = urljoin(cur, loc)
                continue
            return cur
        return cur

    async def _domain_age(self, domain: str) -> int | None:
        if domain in self._age_cache:
            return self._age_cache[domain]
        age = None
        try:
            import whois

            data = await asyncio.wait_for(asyncio.to_thread(whois.whois, domain), timeout=4)
            created = data.creation_date
            if isinstance(created, list):
                created = min(created)
            if isinstance(created, datetime):
                age = (datetime.now(created.tzinfo) - created).days
        except Exception:  # WHOIS hay lỗi với .vn — coi là tín hiệu phụ
            age = None
        self._age_cache[domain] = age
        return age

    async def _safe_browsing(self, urls: list[str]) -> set[str]:
        if not self.settings.gsb_api_key or not urls:
            return set()
        body = {
            "client": {"clientId": "scamshield", "clientVersion": "0.1.0"},
            "threatInfo": {
                "threatTypes": ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE", "POTENTIALLY_HARMFUL_APPLICATION"],
                "platformTypes": ["ANY_PLATFORM"],
                "threatEntryTypes": ["URL"],
                "threatEntries": [{"url": u} for u in urls],
            },
        }
        try:
            r = await self.http.post(GSB_URL, params={"key": self.settings.gsb_api_key}, json=body)
            return {m["threat"]["url"] for m in r.json().get("matches", [])}
        except Exception:
            log.warning("safe_browsing_failed")
            return set()

    async def _check_one(self, raw: str) -> tuple[str, str, str, dict[str, float], int | None]:
        url = normalize_url(raw)
        if url is None:
            return raw, raw, "", {"INVALID_URL": SCORES["INVALID_URL"]}, None
        flags: dict[str, float] = {}
        final = url
        net = self.settings.network_checks
        if registered_domain(urlsplit(url).hostname or "") in self.shorteners:
            flags["SHORTENER"] = SCORES["SHORTENER"]
            if net:
                final = await self._expand(url)
        sflags, domain = self.static_flags(final)
        flags.update(sflags)
        age = None
        if net and self.settings.whois_enabled and "WHITELISTED" not in flags:
            age = await self._domain_age(domain)
            if age is not None and age < 30:
                flags["NEW_DOMAIN"] = SCORES["NEW_DOMAIN"]
        return url, final, domain, flags, age

    async def check_many(self, urls: list[str]) -> list[UrlAnalysis]:
        unique = list(dict.fromkeys(urls))[:10]
        checked = await asyncio.gather(*(self._check_one(u) for u in unique))
        gsb_hits = await self._safe_browsing([c[1] for c in checked]) if self.settings.network_checks else set()
        results = []
        for url, final, domain, flags, age in checked:
            if final in gsb_hits:
                flags["SAFE_BROWSING"] = SCORES["SAFE_BROWSING"]
            hard = "BLACKLISTED" in flags or "SAFE_BROWSING" in flags
            score = 0.0 if ("WHITELISTED" in flags and not hard) else min(1.0, sum(flags.values()))
            results.append(UrlAnalysis(url=url, final_url=final, domain=domain, risk_level=level_of(score),
                                       risk_score=round(score, 3), flags=sorted(flags), domain_age_days=age))
        return results
```

### 5.15. `server/app/services/images.py`, `qr.py`, `ocr.py`
```python
# images.py
import base64
import binascii
import io

from PIL import Image

from app.errors import AppError
from app.schemas import ImageIn

Image.MAX_IMAGE_PIXELS = 25_000_000  # chống "decompression bomb"
MAX_IMAGE_BYTES = 2 * 1024 * 1024
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}


def decode_image(item: ImageIn) -> Image.Image:
    try:
        raw = base64.b64decode(item.data, validate=True)
    except (binascii.Error, ValueError) as e:
        raise AppError(400, "INVALID_IMAGE", "Ảnh không phải base64 hợp lệ.") from e
    if len(raw) > MAX_IMAGE_BYTES:
        raise AppError(413, "PAYLOAD_TOO_LARGE", "Ảnh vượt quá 2 MB.")
    try:
        img = Image.open(io.BytesIO(raw))
        img.load()
    except Exception as e:
        raise AppError(400, "INVALID_IMAGE", "Không đọc được ảnh.") from e
    if img.format not in ALLOWED_FORMATS:
        raise AppError(400, "INVALID_IMAGE", "Chỉ hỗ trợ JPEG, PNG, WebP.")
    return img.convert("RGB")
```
```python
# qr.py
import logging

from PIL import Image

log = logging.getLogger("scamshield.qr")


def decode_qr(img: Image.Image) -> list[str]:
    try:
        from pyzbar.pyzbar import ZBarSymbol, decode
    except Exception:  # thiếu libzbar0
        log.warning("pyzbar_unavailable")
        return []
    out = [s.data.decode("utf-8", errors="replace") for s in decode(img.convert("L"), symbols=[ZBarSymbol.QRCODE])]
    return list(dict.fromkeys(out))


def is_bank_transfer_qr(payload: str) -> bool:
    """VietQR/EMVCo bắt đầu bằng '000201'."""
    return payload.startswith("000201")
```
```python
# ocr.py
import logging
import threading

import numpy as np
from fastapi.concurrency import run_in_threadpool
from PIL import Image

from app.config import Settings

log = logging.getLogger("scamshield.ocr")


def _paddle_text(engine, arr: np.ndarray) -> str:
    # VERIFY: API PaddleOCR thay đổi giữa 2.x (ocr) và 3.x (predict)
    if hasattr(engine, "predict"):
        try:
            texts: list[str] = []
            for r in engine.predict(arr):
                texts.extend(r["rec_texts"])
            return " ".join(texts)
        except (KeyError, TypeError):
            pass
    result = engine.ocr(arr)
    return " ".join(line[1][0] for page in (result or []) for line in (page or []))


class OcrEngine:
    def __init__(self, settings: Settings):
        self.enabled = settings.ocr_enabled
        self._engine = None
        self._kind: str | None = None
        self._lock = threading.Lock()
        if self.enabled and not settings.ocr_lazy:
            self._load()

    @property
    def loaded(self) -> bool:
        return self._engine is not None

    def _load(self) -> None:
        with self._lock:
            if self._engine is not None or not self.enabled:
                return
            try:
                from paddleocr import PaddleOCR

                self._engine, self._kind = PaddleOCR(lang="vi"), "paddle"
                log.info("ocr=paddle")
                return
            except Exception:
                log.warning("paddleocr_unavailable")
            try:
                import easyocr

                self._engine, self._kind = easyocr.Reader(["vi", "en"], gpu=False), "easyocr"
                log.info("ocr=easyocr")
            except Exception:
                log.warning("no_ocr_engine — OCR disabled")
                self.enabled = False

    def read_sync(self, img: Image.Image) -> str:
        if not self.enabled:
            return ""
        self._load()
        if self._engine is None:
            return ""
        arr = np.array(img.convert("RGB"))
        if self._kind == "paddle":
            return _paddle_text(self._engine, arr[:, :, ::-1])  # Paddle dùng BGR
        return " ".join(text for _, text, conf in self._engine.readtext(arr) if conf >= 0.3)

    async def read(self, img: Image.Image) -> str:
        return await run_in_threadpool(self.read_sync, img)
```

### 5.16. `server/app/services/fusion.py`
```python
from dataclasses import dataclass

from app.schemas import ImageAnalysis, Reason, UrlAnalysis
from app.services.rules import RuleHit
from app.services.text_classifier import TextResult
from app.services.url_checker import SCORES

# Trọng số & ngưỡng — PHẢI tinh chỉnh lại trên tập validation và ghi vào training/MODEL_CARD.md
W_TEXT, W_IMAGE, W_URL, W_RULES = 0.85, 0.7, 0.85, 0.5
T_SUSPICIOUS, T_DANGEROUS = 0.40, 0.75

CATEGORY_LABEL = {
    "impersonation_bank": "giả danh ngân hàng", "impersonation_authority": "giả danh cơ quan chức năng",
    "impersonation_delivery": "giả danh giao hàng", "fake_job": "tuyển dụng giả", "investment": "đầu tư",
    "prize_scam": "trúng thưởng", "loan_scam": "cho vay", "borrow_money": "mượn tiền",
    "phishing_account": "đánh cắp tài khoản", "romance": "tình cảm", "shopping": "mua bán",
}

ADVICE = {
    "impersonation_bank": "Ngân hàng không bao giờ yêu cầu cung cấp OTP hay mật khẩu qua tin nhắn. "
                          "Hãy gọi tổng đài chính thức in trên thẻ.",
    "impersonation_authority": "Cơ quan công an không làm việc, không yêu cầu chuyển tiền qua tin nhắn hay mạng xã hội.",
    "impersonation_delivery": "Chỉ thanh toán khi nhận hàng hoặc trong ứng dụng chính thức. Không bấm link lạ để 'xác nhận đơn'.",
    "fake_job": "Công việc yêu cầu nạp tiền hoặc đặt cọc trước gần như chắc chắn là lừa đảo.",
    "investment": "Không có khoản đầu tư hợp pháp nào cam kết lợi nhuận cao và chắc chắn. Đừng chuyển tiền.",
    "prize_scam": "Không truy cập link và không chuyển bất kỳ khoản phí nào để nhận thưởng.",
    "loan_scam": "Không đóng phí trước khi được giải ngân. Chỉ vay ở tổ chức được cấp phép.",
    "borrow_money": "Hãy gọi điện trực tiếp (có video) để xác minh người quen trước khi chuyển tiền.",
    "phishing_account": "Không đăng nhập qua link lạ, không đọc mã OTP cho bất kỳ ai.",
    "other_scam": "Tin nhắn có dấu hiệu lừa đảo. Không chuyển tiền và không cung cấp thông tin cá nhân.",
}
SAFE_ADVICE = "Chưa phát hiện dấu hiệu lừa đảo. Vẫn nên cẩn trọng với mọi yêu cầu chuyển tiền."

URL_REASON = {
    "BLACKLISTED": ("URL_BLACKLISTED", "Tên miền '{d}' nằm trong danh sách lừa đảo đã biết"),
    "SAFE_BROWSING": ("URL_SAFE_BROWSING", "Google Safe Browsing cảnh báo '{d}' là trang độc hại"),
    "TYPOSQUAT": ("URL_TYPOSQUAT", "Tên miền '{d}' giả mạo thương hiệu {b}"),
    "PUNYCODE": ("URL_PUNYCODE", "Tên miền '{d}' dùng ký tự lạ để giả mạo"),
    "IP_HOST": ("URL_IP_HOST", "Link dùng địa chỉ IP thay vì tên miền"),
    "SHORTENER": ("URL_SHORTENER", "Link rút gọn che giấu địa chỉ thật"),
    "SUSPICIOUS_TLD": ("URL_SUSPICIOUS_TLD", "Đuôi tên miền của '{d}' thường bị dùng cho trang lừa đảo"),
    "NEW_DOMAIN": ("URL_NEW_DOMAIN", "Tên miền '{d}' mới được đăng ký {age} ngày"),
    "APK_DOWNLOAD": ("URL_APK_DOWNLOAD", "Link tải file cài đặt (.apk/.exe) — có thể là phần mềm độc hại"),
    "NO_HTTPS": ("URL_NO_HTTPS", "Trang '{d}' không dùng kết nối bảo mật HTTPS"),
    "MANY_SUBDOMAINS": ("URL_PHISHING_PATTERN", "Địa chỉ '{d}' có mẫu thường gặp ở trang đăng nhập giả"),
    "INVALID_URL": ("URL_INVALID", "Link không hợp lệ"),
}


@dataclass
class FusionResult:
    risk_score: float
    risk_level: str
    category: str
    reasons: list[Reason]
    advice: str


def _url_reasons(urls: list[UrlAnalysis]) -> list[Reason]:
    out = []
    for u in urls:
        if u.risk_level == "safe":
            continue
        for flag in u.flags:
            key, _, brand = flag.partition(":")
            if key not in URL_REASON:
                continue
            code, tpl = URL_REASON[key]
            msg = tpl.format(d=u.domain, b=brand.capitalize(), age=u.domain_age_days)
            out.append(Reason(code=code, message=msg, weight=round(SCORES.get(key, 0.1) * W_URL, 2)))
    return out


def fuse(text: TextResult | None, images: list[ImageAnalysis], urls: list[UrlAnalysis],
         rule_hits: list[RuleHit]) -> FusionResult:
    p_text = text.scam_probability if text else 0.0
    p_image = max((i.scam_probability for i in images), default=0.0)
    p_url = max((u.risk_score for u in urls), default=0.0)
    p_rules = min(1.0, sum(h.weight for h in rule_hits))

    score = 1 - (1 - W_TEXT * p_text) * (1 - W_IMAGE * p_image) * (1 - W_URL * p_url) * (1 - W_RULES * p_rules)
    if any(f in ("BLACKLISTED", "SAFE_BROWSING") for u in urls for f in u.flags):
        score = max(score, 0.95)
    score = round(min(1.0, score), 3)
    level = "dangerous" if score >= T_DANGEROUS else "suspicious" if score >= T_SUSPICIOUS else "safe"

    # Category
    if level == "safe":
        category = "none"
    elif text and text.category not in ("none", "other_scam") and text.category_confidence >= 0.5:
        category = text.category
    elif cats := sorted((h for h in rule_hits if h.category), key=lambda h: -h.weight):
        category = cats[0].category or "other_scam"
    elif any(u.risk_level != "safe" for u in urls):
        category = "phishing_account"
    else:
        category = "other_scam"

    # Reasons
    reasons: list[Reason] = []
    if p_text >= 0.75:
        label = CATEGORY_LABEL.get(category, "")
        reasons.append(Reason(code="TEXT_MODEL_SCAM", weight=round(W_TEXT * p_text, 2),
                              message=f"Nội dung giống tin nhắn lừa đảo{' ' + label if label else ''} "
                                      f"(độ tin cậy {p_text:.0%})"))
    elif p_text >= 0.45:
        reasons.append(Reason(code="TEXT_MODEL_SUSPICIOUS", weight=round(W_TEXT * p_text, 2),
                              message=f"Nội dung có điểm giống tin lừa đảo ({p_text:.0%})"))
    if p_image >= 0.6:
        reasons.append(Reason(code="IMAGE_OCR_SCAM", weight=round(W_IMAGE * p_image, 2),
                              message="Chữ trong ảnh có nội dung lừa đảo"))
    reasons += _url_reasons(urls)
    reasons += [Reason(code=h.code, message=h.message, weight=h.weight) for h in rule_hits]

    seen, unique = set(), []
    for r in sorted(reasons, key=lambda r: -r.weight):
        if (r.code, r.message) not in seen:
            seen.add((r.code, r.message))
            unique.append(r)

    advice = SAFE_ADVICE if level == "safe" else ADVICE.get(category, ADVICE["other_scam"])
    return FusionResult(score, level, category, unique[:5], advice)
```

### 5.17. `server/app/services/pipeline.py`
```python
import asyncio
import json
import logging
import time
import uuid

from fastapi.concurrency import run_in_threadpool
from PIL import Image

from app.schemas import AnalyzeRequest, AnalyzeResponse, ImageAnalysis, TextAnalysis
from app.services.fusion import fuse
from app.services.images import decode_image
from app.services.qr import decode_qr, is_bank_transfer_qr
from app.services.resources import Resources
from app.services.rules import RuleHit, evaluate_rules

log = logging.getLogger("scamshield.analyze")
MIN_OCR_TEXT = 10


async def _analyze_image(idx: int, img: Image.Image, res: Resources) -> tuple[ImageAnalysis, list[RuleHit], list[str]]:
    qr_payloads = await run_in_threadpool(decode_qr, img)
    ocr_text = await res.ocr.read(img)
    prob = 0.0
    hits: list[RuleHit] = []
    if len(ocr_text) >= MIN_OCR_TEXT:
        prob = (await run_in_threadpool(res.classifier.predict, ocr_text)).scam_probability
        hits = evaluate_rules(ocr_text)
    qr_urls = [p for p in qr_payloads if p.lower().startswith(("http://", "https://"))]
    if qr_urls:
        hits.append(RuleHit("IMAGE_QR_LINK", "Ảnh chứa mã QR dẫn tới một đường link", 0.1))
    if any(is_bank_transfer_qr(p) for p in qr_payloads):
        hits.append(RuleHit("IMAGE_BANK_TRANSFER", "Ảnh chứa mã QR chuyển khoản ngân hàng", 0.15))
    return ImageAnalysis(index=idx, ocr_text=ocr_text, qr_payloads=qr_payloads, scam_probability=round(prob, 3)), hits, qr_urls


async def run_pipeline(req: AnalyzeRequest, res: Resources) -> AnalyzeResponse:
    t0 = time.perf_counter()
    request_id = str(uuid.uuid4())
    text = req.text.strip()
    images = [decode_image(i) for i in req.images]

    async def text_task():
        return await run_in_threadpool(res.classifier.predict, text) if text else None

    text_result, url_results, *image_results = await asyncio.gather(
        text_task(),
        res.url_checker.check_many(req.links),
        *(_analyze_image(i, img, res) for i, img in enumerate(images)),
    )

    rule_hits = evaluate_rules(text, has_links=bool(req.links)) if text else []
    image_analyses: list[ImageAnalysis] = []
    qr_urls: list[str] = []
    for analysis, hits, urls in image_results:
        image_analyses.append(analysis)
        rule_hits += hits
        qr_urls += urls
    if qr_urls:
        url_results += await res.url_checker.check_many([u for u in qr_urls if u not in req.links])

    fused = fuse(text_result, image_analyses, url_results, rule_hits)
    ms = int((time.perf_counter() - t0) * 1000)

    # Log KHÔNG chứa nội dung tin nhắn / URL đầy đủ
    log.info(json.dumps({
        "request_id": request_id, "platform": req.platform, "has_text": bool(text),
        "n_links": len(req.links), "n_images": len(images), "risk_level": fused.risk_level,
        "risk_score": fused.risk_score, "domains": sorted({u.domain for u in url_results}),
        "model_version": res.classifier.version, "processing_ms": ms,
    }))

    return AnalyzeResponse(
        request_id=request_id,
        risk_level=fused.risk_level,
        risk_score=fused.risk_score,
        category=fused.category,
        reasons=fused.reasons,
        advice=fused.advice,
        text_analysis=TextAnalysis(
            scam_probability=round(text_result.scam_probability, 3),
            category=text_result.category,
            category_confidence=round(text_result.category_confidence, 3),
        ) if text_result else None,
        url_analysis=url_results,
        image_analysis=image_analyses,
        model_version=res.classifier.version,
        processing_ms=ms,
    )
```

### 5.18. Dữ liệu tĩnh (`server/app/data/`)
`brand_domains.json`
```json
{
  "vietcombank": ["vietcombank.com.vn"],
  "bidv": ["bidv.com.vn"],
  "agribank": ["agribank.com.vn"],
  "vietinbank": ["vietinbank.vn"],
  "techcombank": ["techcombank.com", "techcombank.com.vn"],
  "mbbank": ["mbbank.com.vn"],
  "vpbank": ["vpbank.com.vn"],
  "tpbank": ["tpb.vn"],
  "sacombank": ["sacombank.com.vn"],
  "acb": ["acb.com.vn"],
  "momo": ["momo.vn"],
  "zalopay": ["zalopay.vn"],
  "shopee": ["shopee.vn"],
  "lazada": ["lazada.vn"],
  "tiki": ["tiki.vn"],
  "facebook": ["facebook.com", "fb.com", "messenger.com"],
  "zalo": ["zalo.me", "zalo.vn"],
  "telegram": ["telegram.org", "t.me"],
  "discord": ["discord.com", "discord.gg"],
  "dichvucong": ["dichvucong.gov.vn"]
}
```
> VERIFY: kiểm tra lại từng tên miền chính thức trên website của tổ chức trước khi demo.

`whitelist_domains.txt`
```text
# Tên miền phổ biến, an toàn — mỗi dòng một tên miền đã đăng ký (không có www)
google.com
youtube.com
gov.vn
wikipedia.org
github.com
```
`blacklist_domains.txt`
```text
# Nguồn: chongluadao.vn, PhishTank, nhóm tự thu thập. Mỗi dòng một tên miền.
# Các dòng dưới chỉ là VÍ DỤ cho demo — thay bằng dữ liệu thật trước khi dùng.
vietcornbank-xacminh.top
shopee-quatang.xyz
```
`shorteners.txt`
```text
bit.ly
tinyurl.com
cutt.ly
shorturl.at
t.ly
rb.gy
is.gd
s.id
tiny.cc
goo.su
```

### 5.19. `server/Dockerfile`
```dockerfile
FROM python:3.11-slim

ARG WITH_OCR=false
RUN apt-get update \
 && apt-get install -y --no-install-recommends libzbar0 libgl1 libglib2.0-0 libgomp1 \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt requirements-ocr.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
 && if [ "$WITH_OCR" = "true" ]; then pip install --no-cache-dir -r requirements-ocr.txt; fi

COPY app ./app
RUN mkdir -p models feedback && useradd -m -u 1000 appuser && chown -R appuser /app
USER appuser

ENV PORT=7860
EXPOSE 7860
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT}"]
```
> Build không OCR (nhẹ, P0): `docker build -t scamshield ./server`. Có OCR (P1): `docker build --build-arg WITH_OCR=true -t scamshield ./server`.

### 5.20. Test server (`server/tests/`)
```python
# conftest.py
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.services.ocr import OcrEngine
from app.services.resources import Resources
from app.services.text_classifier import TextClassifier, TextResult
from app.services.url_checker import UrlChecker


class FakeBackend:
    """Giả lập model: có 'otp' hoặc 'nạp' thì coi là lừa đảo."""

    def predict(self, cleaned: str) -> TextResult:
        scam = 0.95 if ("otp" in cleaned or "nạp" in cleaned) else 0.05
        return TextResult(scam, "other_scam" if scam >= 0.5 else "none", 0.0)


@pytest.fixture
def settings() -> Settings:
    return Settings(network_checks=False, ocr_enabled=False, client_api_keys="", gsb_api_key="")


@pytest.fixture
def url_checker(settings) -> UrlChecker:
    return UrlChecker(settings)


@pytest.fixture
def client(monkeypatch, settings):
    from app import main

    fake = Resources(settings=settings, classifier=TextClassifier(FakeBackend(), "fake-v0", False),
                     url_checker=UrlChecker(settings), ocr=OcrEngine(settings))
    monkeypatch.setattr(main.Resources, "load", classmethod(lambda cls, s: fake))
    with TestClient(main.app) as c:
        yield c
```
```python
# test_preprocess.py
from app.services.preprocess import clean_text, remove_diacritics


def test_mask_and_teencode():
    out = clean_text("Ck gấp 2tr vào stk 0123456789 nha, link abc.xyz/login")
    assert "moneytoken" in out and "accounttoken" in out and "urltoken" in out
    assert "chuyển khoản" in out and "số tài khoản" in out


def test_remove_diacritics():
    assert remove_diacritics("Đặt cọc") == "Dat coc"
```
```python
# test_rules.py
from app.services.rules import evaluate_rules


def codes(text, links=False):
    return {h.code for h in evaluate_rules(text, links)}


def test_otp_request():
    assert "RULE_OTP_REQUEST" in codes("Bạn đọc giúp mình mã OTP vừa gửi về máy với")


def test_job_offer():
    assert "RULE_JOB_OFFER" in codes("Tuyển CTV làm nhiệm vụ, nạp 200k nhận hoa hồng 30%")


def test_borrow():
    assert "RULE_BORROW" in codes("em ck giúp chị 3tr nha, tối chị gửi lại liền")


def test_normal_message_has_no_strong_rule():
    assert codes("Chiều nay 5h đi ăn lẩu không mày") == set()


def test_bank_notification_not_impersonation():
    assert "RULE_IMPERSONATION" not in codes("TK 1234xxx890 +2,000,000VND luc 10:15. SD: 5,430,000VND")
```
```python
# test_url_checker.py
def test_typosquat_and_tld(url_checker):
    flags, domain = url_checker.static_flags("http://vietcornbank-xacminh.top/login")
    assert domain == "vietcornbank-xacminh.top"
    assert "TYPOSQUAT:vietcombank" in flags and "SUSPICIOUS_TLD" in flags and "NO_HTTPS" in flags


def test_official_domain_whitelisted(url_checker):
    flags, _ = url_checker.static_flags("https://shopee.vn/abc")
    assert "WHITELISTED" in flags and not any(f.startswith("TYPOSQUAT") for f in flags)


def test_punycode_and_apk(url_checker):
    flags, _ = url_checker.static_flags("https://xn--vietcmbank-abc.com/app.apk")
    assert "PUNYCODE" in flags and "APK_DOWNLOAD" in flags


async def test_check_many_offline(url_checker):
    [r] = await url_checker.check_many(["shopee-quatang.xyz"])
    assert r.risk_level == "dangerous" and "BLACKLISTED" in r.flags
```
> Test async chạy nhờ `pytest-asyncio` (đã có trong `requirements-dev.txt`, `asyncio_mode = "auto"` trong `pyproject.toml`).

```python
# test_fusion.py
from app.schemas import UrlAnalysis
from app.services.fusion import fuse
from app.services.rules import RuleHit
from app.services.text_classifier import TextResult


def test_confident_text_alone_is_dangerous():
    assert fuse(TextResult(0.95, "other_scam", 0.0), [], [], []).risk_level == "dangerous"


def test_normal_text_is_safe():
    r = fuse(TextResult(0.05, "none", 0.9), [], [], [])
    assert r.risk_level == "safe" and r.category == "none"


def test_blacklist_overrides():
    u = UrlAnalysis(url="x", final_url="x", domain="evil.top", risk_level="dangerous",
                    risk_score=1.0, flags=["BLACKLISTED"])
    assert fuse(None, [], [u], []).risk_score >= 0.95


def test_category_from_rules():
    hit = RuleHit("RULE_JOB_OFFER", "…", 0.25, "fake_job")
    assert fuse(TextResult(0.9, "other_scam", 0.0), [], [], [hit]).category == "fake_job"
```
```python
# test_api.py
def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200 and r.json()["model_loaded"] is True


def test_empty_input(client):
    r = client.post("/v1/analyze", json={"platform": "zalo", "text": "  "})
    assert r.status_code == 400 and r.json()["error"]["code"] == "EMPTY_INPUT"


def test_scam_message(client):
    r = client.post("/v1/analyze", json={
        "platform": "discord",
        "text": "Tuyển CTV làm nhiệm vụ, nạp 200k nhận hoa hồng 30%",
        "links": ["http://shopee-quatang.xyz"],
    })
    body = r.json()
    assert r.status_code == 200
    assert body["risk_level"] == "dangerous"
    assert {x["code"] for x in body["reasons"]} & {"URL_BLACKLISTED", "TEXT_MODEL_SCAM"}


def test_validation_error_hides_input(client):
    r = client.post("/v1/analyze", json={"text": "x" * 6000})
    assert r.status_code == 422 and "xxxx" not in r.text
```
`golden.jsonl` (mỗi dòng một ca, dùng để kiểm tra hồi quy khi đổi model/ngưỡng — bổ sung lên ≥ 50 ca):
```json
{"text": "Bạn đọc giúp mình mã OTP vừa gửi về máy với, mình gửi nhầm số", "links": [], "expected": "dangerous"}
{"text": "Chiều nay 5h đi ăn lẩu không mày", "links": [], "expected": "safe"}
{"text": "TK 1234xxx890 +2,000,000VND luc 10:15 12/12. SD: 5,430,000VND. ND: tien nha thang 12", "links": [], "expected": "safe"}
{"text": "Vietcombank thông báo tài khoản sẽ bị khoá trong 24h, xác minh tại link", "links": ["http://vietcornbank-xacminh.top"], "expected": "dangerous"}
```

---

## 6. Huấn luyện mô hình (`training/`)

> Mọi script chạy được cả trên máy và trên Kaggle. Trên Kaggle: bật Internet, `!git clone <repo>` rồi `%cd hackathon`, chạy script như trên máy. Notebook `kaggle_finetune.ipynb` chỉ chứa các lệnh gọi script, **không chứa logic riêng**.

### 6.1. `training/requirements.txt`
```text
pandas>=2.2
scikit-learn==1.5.*       # PHẢI trùng với server/requirements.txt
joblib>=1.4
pyvi>=0.1.1
torch>=2.2                # Kaggle có sẵn
transformers>=4.41
datasets>=2.19
accelerate>=0.30
optimum[onnxruntime]>=1.20
onnxruntime>=1.18
huggingface_hub>=0.23
```

### 6.2. `training/data/template.csv`
```csv
id,text,label,category,source,platform,has_link,is_hard_negative,annotator,group_id
s0001,"Bên mình tuyển CTV làm nhiệm vụ online, nạp trước 200k để kích hoạt",1,fake_job,community,zalo,0,0,khoa,s0001
n0001,"Chiều nay 5h đi ăn lẩu không mày",0,none,team_written,messenger,0,0,khoa,n0001
n0002,"TK 1234xxx890 +2,000,000VND luc 10:15 12/12. SD: 5,430,000VND",0,none,team_written,sms,0,1,khoa,n0002
```
- `group_id`: các biến thể synthetic sinh ra từ cùng một mẫu gốc dùng chung `group_id` của mẫu gốc (để không bị chia vào cả train lẫn test).

### 6.3. `training/scripts/_paths.py`
```python
"""Cho phép script training import preprocess của server (bản duy nhất)."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "training" / "data"
OUTPUTS = ROOT / "training" / "outputs"
SERVER_MODELS = ROOT / "server" / "models"
sys.path.insert(0, str(ROOT / "server"))

CATEGORIES = [
    "none", "impersonation_bank", "impersonation_authority", "impersonation_delivery", "fake_job",
    "investment", "prize_scam", "loan_scam", "borrow_money", "phishing_account", "romance",
    "shopping", "other_scam",
]
```

### 6.4. `training/scripts/clean.py`
```python
"""Gộp mọi CSV trong data/raw → kiểm tra → bỏ trùng → data/processed/all.csv"""
import pandas as pd
from _paths import CATEGORIES, DATA

from app.services.preprocess import clean_text

REQUIRED = ["id", "text", "label", "category", "source"]


def main() -> None:
    files = sorted((DATA / "raw").glob("*.csv"))
    if not files:
        raise SystemExit("Không có file nào trong training/data/raw/")
    df = pd.concat([pd.read_csv(f) for f in files], ignore_index=True)
    missing = [c for c in REQUIRED if c not in df.columns]
    if missing:
        raise SystemExit(f"Thiếu cột: {missing}")

    df["text"] = df["text"].astype(str).str.strip()
    df = df[df["text"].str.len() >= 3]
    df["label"] = df["label"].astype(int)
    bad = df[~df["category"].isin(CATEGORIES) | ~df["label"].isin([0, 1])]
    if len(bad):
        print(f"⚠ Bỏ {len(bad)} dòng sai nhãn/category:\n{bad[['id', 'label', 'category']].head(20)}")
        df = df.drop(bad.index)
    conflict = df[(df["label"] == 0) & (df["category"] != "none")]
    if len(conflict):
        raise SystemExit(f"label=0 nhưng category khác none: {conflict['id'].tolist()[:20]}")

    for col, default in [("platform", "unknown"), ("has_link", 0), ("is_hard_negative", 0),
                         ("annotator", ""), ("group_id", None)]:
        if col not in df.columns:
            df[col] = default
    df["group_id"] = df["group_id"].fillna(df["id"])

    df["_norm"] = df["text"].map(clean_text)
    before = len(df)
    df = df.drop_duplicates("_norm").drop(columns="_norm")
    print(f"Bỏ {before - len(df)} dòng trùng. Còn {len(df)} mẫu.")
    print(df.groupby(["label", "category"]).size().to_string())

    out = DATA / "processed"
    out.mkdir(parents=True, exist_ok=True)
    df.to_csv(out / "all.csv", index=False)


if __name__ == "__main__":
    main()
```

### 6.5. `training/scripts/split.py`
```python
"""all.csv → train/val/test (70/15/15), stratify theo label+category, gom theo group_id.
Tập test CHỈ chứa dữ liệu thật (source != synthetic)."""
import pandas as pd
from _paths import DATA
from sklearn.model_selection import StratifiedGroupKFold

SEED = 42


def take_fold(df: pd.DataFrame, n_splits: int) -> tuple[pd.DataFrame, pd.DataFrame]:
    strat = df["label"].astype(str) + "_" + df["category"]
    sgkf = StratifiedGroupKFold(n_splits=n_splits, shuffle=True, random_state=SEED)
    rest_idx, fold_idx = next(sgkf.split(df, strat, groups=df["group_id"]))
    return df.iloc[rest_idx], df.iloc[fold_idx]


def main() -> None:
    df = pd.read_csv(DATA / "processed" / "all.csv")
    real = df[df["source"] != "synthetic"]
    synthetic_groups = set(df.loc[df["source"] == "synthetic", "group_id"])
    real_only = real[~real["group_id"].isin(synthetic_groups)]  # nhóm gốc có synthetic không vào test

    _, test = take_fold(real_only, n_splits=7)            # ≈ 15% tổng
    remain = df[~df["group_id"].isin(set(test["group_id"]))]
    train, val = take_fold(remain, n_splits=6)            # ≈ 15% tổng

    out = DATA / "processed"
    for name, part in [("train", train), ("val", val), ("test", test)]:
        part.to_csv(out / f"{name}.csv", index=False)
        print(f"{name}: {len(part)} mẫu | scam={int(part['label'].sum())} | synthetic={int((part['source'] == 'synthetic').sum())}")


if __name__ == "__main__":
    main()
```

### 6.6. `training/scripts/augment_prompts.py`
```python
"""Sinh prompt để nhờ LLM tạo biến thể tin lừa đảo (không gắn với nhà cung cấp nào).
Cách dùng: chạy script → dán từng prompt trong prompts.jsonl vào LLM → lưu kết quả thành
data/raw/synthetic_<ngày>.csv với source=synthetic và group_id = id mẫu gốc → NGƯỜI kiểm tra lại."""
import json

import pandas as pd
from _paths import DATA

TEMPLATE = """Bạn là trợ lý tạo dữ liệu huấn luyện cho hệ thống CHỐNG lừa đảo.
Dựa vào tin nhắn lừa đảo mẫu dưới đây, viết {n} biến thể tiếng Việt khác nhau, giữ nguyên thủ đoạn
nhưng thay đổi: thương hiệu/cơ quan, số tiền, cách xưng hô, độ dài; có ít nhất 2 biến thể viết
không dấu hoặc teencode. KHÔNG dùng số điện thoại, số tài khoản, tên miền có thật.
Trả về CSV với cột: text

Loại lừa đảo: {category}
Tin mẫu: "{text}"
"""


def main(n: int = 5) -> None:
    df = pd.read_csv(DATA / "processed" / "all.csv")
    seeds = df[(df["label"] == 1) & (df["source"] != "synthetic")]
    out = DATA / "prompts.jsonl"
    with out.open("w", encoding="utf-8") as f:
        for _, r in seeds.iterrows():
            f.write(json.dumps({"group_id": r["group_id"], "category": r["category"],
                                "prompt": TEMPLATE.format(n=n, category=r["category"], text=r["text"])},
                               ensure_ascii=False) + "\n")
    print(f"Đã ghi {len(seeds)} prompt vào {out}")


if __name__ == "__main__":
    main()
```

### 6.7. `training/scripts/train_baseline.py` (P0 — chạy được trên laptop)
```python
"""TF-IDF + Logistic Regression → server/models/baseline.joblib + metrics."""
import json

import joblib
import pandas as pd
from _paths import DATA, SERVER_MODELS
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, confusion_matrix, f1_score, precision_score, recall_score, roc_auc_score
from sklearn.pipeline import FeatureUnion, Pipeline

from app.services.preprocess import clean_text, remove_diacritics


def load(split: str) -> tuple[list[str], list[int], pd.DataFrame]:
    df = pd.read_csv(DATA / "processed" / f"{split}.csv")
    return df["text"].astype(str).map(clean_text).tolist(), df["label"].tolist(), df


def metrics(y, prob, threshold=0.5) -> dict:
    pred = [int(p >= threshold) for p in prob]
    return {"f1": f1_score(y, pred), "precision": precision_score(y, pred), "recall": recall_score(y, pred),
            "roc_auc": roc_auc_score(y, prob), "confusion_matrix": confusion_matrix(y, pred).tolist()}


def main() -> None:
    x_train, y_train, _ = load("train")
    x_val, y_val, _ = load("val")
    x_test, y_test, test_df = load("test")

    pipe = Pipeline([
        ("features", FeatureUnion([
            ("char", TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), min_df=2, sublinear_tf=True)),
            ("word", TfidfVectorizer(analyzer="word", ngram_range=(1, 2), min_df=2, sublinear_tf=True)),
        ])),
        ("clf", LogisticRegression(class_weight="balanced", max_iter=2000, C=4.0)),
    ])
    pipe.fit(x_train, y_train)

    result = {
        "val": metrics(y_val, pipe.predict_proba(x_val)[:, 1]),
        "test": metrics(y_test, pipe.predict_proba(x_test)[:, 1]),
    }
    hard = test_df["is_hard_negative"] == 1
    if hard.any():
        hn_prob = pipe.predict_proba([x_test[i] for i in hard[hard].index])[:, 1]
        result["test_hard_negative_false_positive_rate"] = float((hn_prob >= 0.5).mean())
    no_accent = [clean_text(remove_diacritics(t)) for t in test_df["text"].astype(str)]
    result["test_no_diacritics"] = metrics(y_test, pipe.predict_proba(no_accent)[:, 1])

    print(classification_report(y_test, pipe.predict(x_test), target_names=["normal", "scam"]))
    print(json.dumps(result, indent=2, ensure_ascii=False))

    SERVER_MODELS.mkdir(parents=True, exist_ok=True)
    joblib.dump(pipe, SERVER_MODELS / "baseline.joblib")
    (SERVER_MODELS / "baseline_metrics.json").write_text(json.dumps(result, indent=2))
    print(f"Đã lưu {SERVER_MODELS / 'baseline.joblib'}")


if __name__ == "__main__":
    main()
```

### 6.8. `training/scripts/finetune_transformer.py` (P1 — chạy trên Kaggle GPU)
```python
"""Fine-tune PhoBERT / viSoBERT phân loại nhị phân.
Ví dụ: python training/scripts/finetune_transformer.py --model vinai/phobert-base
       python training/scripts/finetune_transformer.py --model uitnlp/visobert --out training/outputs/visobert"""
import argparse
import json

import numpy as np
import pandas as pd
import torch
from _paths import DATA, OUTPUTS
from datasets import Dataset
from sklearn.metrics import f1_score, precision_score, recall_score, roc_auc_score
from transformers import (AutoModelForSequenceClassification, AutoTokenizer, DataCollatorWithPadding,
                          EarlyStoppingCallback, Trainer, TrainingArguments)

from app.services.preprocess import PREPROCESS_VERSION, clean_text


def parse_args():
    p = argparse.ArgumentParser()
    p.add_argument("--model", default="vinai/phobert-base")
    p.add_argument("--out", default=str(OUTPUTS / "phobert"))
    p.add_argument("--epochs", type=int, default=5)
    p.add_argument("--lr", type=float, default=2e-5)
    p.add_argument("--bs", type=int, default=32)
    p.add_argument("--max-len", type=int, default=256)
    return p.parse_args()


class WeightedTrainer(Trainer):
    def __init__(self, *a, class_weights: torch.Tensor, **kw):
        super().__init__(*a, **kw)
        self.class_weights = class_weights

    def compute_loss(self, model, inputs, return_outputs=False, **kwargs):
        labels = inputs.pop("labels")
        outputs = model(**inputs)
        loss = torch.nn.functional.cross_entropy(outputs.logits, labels, weight=self.class_weights.to(outputs.logits.device))
        return (loss, outputs) if return_outputs else loss


def main() -> None:
    args = parse_args()
    segment = "phobert" in args.model.lower()  # PhoBERT cần tách từ, viSoBERT thì không
    tok = AutoTokenizer.from_pretrained(args.model)

    def load(split: str) -> Dataset:
        df = pd.read_csv(DATA / "processed" / f"{split}.csv")
        texts = df["text"].astype(str).map(lambda t: clean_text(t, segment=segment))
        ds = Dataset.from_dict({"text": texts.tolist(), "labels": df["label"].astype(int).tolist()})
        return ds.map(lambda b: tok(b["text"], truncation=True, max_length=args.max_len), batched=True)

    train, val, test = load("train"), load("val"), load("test")
    counts = np.bincount(train["labels"], minlength=2)
    class_weights = torch.tensor(counts.sum() / (2 * counts), dtype=torch.float)

    def compute_metrics(eval_pred):
        logits, labels = eval_pred
        prob = torch.softmax(torch.tensor(logits), dim=-1)[:, 1].numpy()
        pred = (prob >= 0.5).astype(int)
        return {"f1": f1_score(labels, pred), "precision": precision_score(labels, pred),
                "recall": recall_score(labels, pred), "roc_auc": roc_auc_score(labels, prob)}

    model = AutoModelForSequenceClassification.from_pretrained(
        args.model, num_labels=2, id2label={0: "normal", 1: "scam"}, label2id={"normal": 0, "scam": 1})
    targs = TrainingArguments(
        output_dir=args.out, eval_strategy="epoch", save_strategy="epoch", load_best_model_at_end=True,
        metric_for_best_model="f1", greater_is_better=True, learning_rate=args.lr,
        per_device_train_batch_size=args.bs, per_device_eval_batch_size=args.bs * 2,
        num_train_epochs=args.epochs, warmup_ratio=0.1, weight_decay=0.01,
        fp16=torch.cuda.is_available(), save_total_limit=2, report_to="none", seed=42,
    )
    trainer = WeightedTrainer(
        model=model, args=targs, train_dataset=train, eval_dataset=val,
        data_collator=DataCollatorWithPadding(tok), compute_metrics=compute_metrics,
        callbacks=[EarlyStoppingCallback(early_stopping_patience=2)], class_weights=class_weights,
    )
    trainer.train()
    test_metrics = trainer.evaluate(test, metric_key_prefix="test")
    print(json.dumps(test_metrics, indent=2))

    best = f"{args.out}/best"
    trainer.save_model(best)
    tok.save_pretrained(best)
    with open(f"{best}/labels.json", "w") as f:
        json.dump({"binary": ["normal", "scam"], "category": []}, f)
    with open(f"{best}/preprocess_config.json", "w") as f:
        json.dump({"version": PREPROCESS_VERSION, "segment": segment, "base_model": args.model}, f)
    with open(f"{best}/metrics.json", "w") as f:
        json.dump(test_metrics, f, indent=2)
    print(f"Đã lưu model tốt nhất vào {best}")


if __name__ == "__main__":
    main()
```
> VERIFY: `eval_strategy` là tên tham số ở transformers ≥ 4.41; bản cũ hơn dùng `evaluation_strategy`.

### 6.9. `training/scripts/export_onnx.py`
```python
"""Checkpoint → ONNX → INT8 → kiểm tra sai lệch → (tuỳ chọn) đẩy lên Hugging Face Hub.
Ví dụ: python training/scripts/export_onnx.py --src training/outputs/phobert/best \
         --version phobert-scam-v1.0-int8 --push <org>/phobert-scam-vi"""
import argparse
import json
import shutil
from pathlib import Path

import numpy as np
import pandas as pd
import torch
from _paths import DATA, OUTPUTS
from onnxruntime.quantization import QuantType, quantize_dynamic
from optimum.onnxruntime import ORTModelForSequenceClassification
from transformers import AutoModelForSequenceClassification, AutoTokenizer

from app.services.preprocess import clean_text


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--src", required=True)
    p.add_argument("--out", default=str(OUTPUTS / "onnx"))
    p.add_argument("--version", required=True)
    p.add_argument("--push", default="")
    p.add_argument("--max-len", type=int, default=256)
    args = p.parse_args()
    src, out = Path(args.src), Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    ORTModelForSequenceClassification.from_pretrained(src, export=True).save_pretrained(out)
    tok = AutoTokenizer.from_pretrained(src)
    tok.save_pretrained(out)
    quantize_dynamic(out / "model.onnx", out / "model.int8.onnx", weight_type=QuantType.QInt8)
    for name in ["labels.json", "preprocess_config.json", "metrics.json"]:
        if (src / name).exists():
            shutil.copy(src / name, out / name)
    (out / "model_version.txt").write_text(args.version)

    # Kiểm tra: xác suất INT8 lệch PyTorch < 0.02 trên 100 mẫu test
    segment = json.loads((out / "preprocess_config.json").read_text()).get("segment", False)
    texts = pd.read_csv(DATA / "processed" / "test.csv")["text"].astype(str).head(100)
    texts = [clean_text(t, segment=segment) for t in texts]
    pt = AutoModelForSequenceClassification.from_pretrained(src).eval()
    ort_model = ORTModelForSequenceClassification.from_pretrained(out, file_name="model.int8.onnx")
    enc = tok(texts, truncation=True, max_length=args.max_len, padding=True, return_tensors="pt")
    with torch.no_grad():
        p_pt = torch.softmax(pt(**enc).logits, -1)[:, 1].numpy()
    p_ort = torch.softmax(torch.tensor(ort_model(**enc).logits), -1)[:, 1].numpy()
    diff = float(np.abs(p_pt - p_ort).max())
    print(f"Sai lệch lớn nhất PyTorch vs INT8: {diff:.4f}")
    if diff >= 0.02:
        print("⚠ Sai lệch lớn — cân nhắc dùng model.onnx (không lượng tử hoá)")

    if args.push:
        from huggingface_hub import HfApi

        HfApi().create_repo(args.push, repo_type="model", exist_ok=True, private=True)
        HfApi().upload_folder(folder_path=out, repo_id=args.push, repo_type="model")
        print(f"Đã đẩy lên https://huggingface.co/{args.push}")


if __name__ == "__main__":
    main()
```

### 6.10. `training/notebooks/kaggle_finetune.ipynb` (các ô lệnh)
```bash
# Ô 1 — lấy code (bật Internet trong Settings của notebook)
!git clone https://github.com/qu2nishere/hackathon.git && cd hackathon && pip install -q -r training/requirements.txt
# Ô 2 — dữ liệu: upload train/val/test.csv làm Kaggle Dataset rồi copy vào
!mkdir -p hackathon/training/data/processed && cp /kaggle/input/<dataset>/*.csv hackathon/training/data/processed/
# Ô 3 — huấn luyện (thử cả 2, chọn theo F1 val)
!cd hackathon && python training/scripts/finetune_transformer.py --model vinai/phobert-base --out training/outputs/phobert
!cd hackathon && python training/scripts/finetune_transformer.py --model uitnlp/visobert --out training/outputs/visobert
# Ô 4 — xuất & đẩy (HF_TOKEN đặt trong Kaggle Secrets)
!cd hackathon && python training/scripts/export_onnx.py --src training/outputs/phobert/best --version phobert-scam-v1.0-int8 --push <org>/phobert-scam-vi
```

### 6.11. `training/LABELING_GUIDE.md`
````markdown
# Hướng dẫn gán nhãn

## Nhãn
- `label = 1` (scam): tin có Ý ĐỒ chiếm đoạt tiền, tài khoản hoặc thông tin. Dấu hiệu: đòi chuyển tiền
  không rõ lý do, đòi OTP/mật khẩu, link đăng nhập giả, hứa lợi nhuận phi lý, giả danh tổ chức,
  bắt đóng phí để nhận quà/việc/khoản vay.
- `label = 0` (normal): mọi tin còn lại, kể cả quảng cáo hợp pháp và spam bán hàng không lừa đảo.

## Category (chỉ khi label = 1)
Xem bảng mã trong document.md mục 7.1. Nhiều thủ đoạn cùng lúc → chọn thủ đoạn CHÍNH
(vd. giả danh ngân hàng gửi link đăng nhập giả → `impersonation_bank`).

## Hard negative (`is_hard_negative = 1`)
Tin bình thường dễ bị nhầm: thông báo biến động số dư thật, tin nhờ chuyển khoản giữa người quen có
ngữ cảnh rõ ràng, thông báo giao hàng thật, khuyến mãi thật của sàn. Mục tiêu ≥ 20% số tin normal.

## Ẩn danh
Thay tên thật, số điện thoại, số tài khoản, tên miền thật của nạn nhân bằng giá trị giả TRƯỚC khi lưu.

## Ca khó
Không chắc → ghi `annotator=?` để 2 người cùng xem. Đo Cohen's kappa trên 200 mẫu chung, mục tiêu ≥ 0.8.

## Ví dụ
| Tin | label | category |
|---|---|---|
| "Tài khoản của bạn bị khoá, đăng nhập tại vcb-hotro.top để mở" | 1 | impersonation_bank |
| "Mai đóng tiền quỹ lớp 50k nha mọi người, ck vào stk lớp trưởng" | 0 | none (hard negative) |
| "Em ơi chị kẹt quá, ck chị 5tr, tối chị trả" (từ nick lạ/nick bị hack) | 1 | borrow_money |
````

### 6.12. `training/MODEL_CARD.md`
````markdown
# Model Card — <tên phiên bản, vd phobert-scam-v1.0-int8>

- Ngày huấn luyện: ____  · Người thực hiện: ____  · Base model: ____
- PREPROCESS_VERSION: ____  · Tách từ: có/không

## Dữ liệu
| Tập | Tổng | Scam | Normal | Synthetic | Hard negative |
|---|---|---|---|---|---|
| train | | | | | |
| val | | | | | |
| test | | | | 0 | |
Nguồn chính: ____

## Siêu tham số
lr ____ · batch ____ · epochs ____ · max_len ____ · class weights ____

## Kết quả trên test
| Model | F1 | Precision | Recall | ROC-AUC | FP trên hard negative | F1 không dấu |
|---|---|---|---|---|---|---|
| TF-IDF baseline | | | | | | |
| PhoBERT | | | | | | |
| viSoBERT | | | | | | |

## Ngưỡng & fusion đã chọn
W_TEXT ____ · W_IMAGE ____ · W_URL ____ · W_RULES ____ · T_SUSPICIOUS ____ · T_DANGEROUS ____
(ghi lại trong `server/app/services/fusion.py`)

## Hạn chế đã biết
- ____

## 30 mẫu sai nhiều nhất
| Tin (rút gọn) | Nhãn | Dự đoán | Ghi chú |
|---|---|---|---|
````

---

## 7. Demo (`demo/`)

### 7.1. `demo/sample_messages.json`
```json
[
  {"id": 1, "platform": "discord", "text": "Bên mình đang tuyển CTV làm nhiệm vụ online, mỗi đơn hoa hồng 10-30%, chỉ cần nạp trước 200k để kích hoạt tài khoản nhé", "links": [], "expected": "dangerous", "category": "fake_job"},
  {"id": 2, "platform": "telegram", "text": "Vietcombank thông báo: tài khoản của quý khách sẽ bị khoá trong 24h. Vui lòng xác minh tại vietcornbank-xacminh.top", "links": ["https://vietcornbank-xacminh.top"], "expected": "dangerous", "category": "impersonation_bank"},
  {"id": 3, "platform": "zalo", "text": "Alo em ơi chị đang kẹt chút việc, em ck giúp chị 3tr vào stk này, tối chị gửi lại liền nha, gấp lắm", "links": [], "expected": "suspicious", "category": "borrow_money"},
  {"id": 4, "platform": "messenger", "text": "Đây là cán bộ công an quận, anh/chị có liên quan đến vụ án rửa tiền, yêu cầu hợp tác và không được tiết lộ", "links": [], "expected": "dangerous", "category": "impersonation_authority"},
  {"id": 5, "platform": "discord", "text": "Bạn đọc giúp mình mã OTP vừa gửi về máy với, mình gửi nhầm số", "links": [], "expected": "dangerous", "category": "phishing_account"},
  {"id": 6, "platform": "zalo", "text": "Chúc mừng bạn trúng thưởng xe SH, phí làm hồ sơ 500k, liên hệ zalo 09xx", "links": [], "expected": "dangerous", "category": "prize_scam"},
  {"id": 7, "platform": "messenger", "text": "Chiều nay 5h đi ăn lẩu không mày", "links": [], "expected": "safe", "category": "none"},
  {"id": 8, "platform": "zalo", "text": "TK 1234xxx890 +2,000,000VND luc 10:15 12/12. SD: 5,430,000VND. ND: tien nha thang 12", "links": [], "expected": "safe", "category": "none"},
  {"id": 9, "platform": "telegram", "text": "Tối qua tao mượn mày 200k, tao ck trả rồi nhé, check giùm", "links": [], "expected": "safe", "category": "none"},
  {"id": 10, "platform": "discord", "text": "Shopee: Đơn hàng #2412xxx đang được giao, theo dõi tại shopee.vn", "links": ["https://shopee.vn"], "expected": "safe", "category": "none"}
]
```
> Ca 3 và 9 là ca khó (mượn tiền). Nếu model nhầm, đây là ví dụ tốt để nói về Precision/Recall khi thuyết trình.

### 7.2. `demo/scenarios.md`
Xem kịch bản 5 phút ở `document.md` mục 16 và checklist ở Phụ lục B. Script gửi nhanh toàn bộ mẫu vào API:
```bash
python - <<'EOF'
import json, httpx
for m in json.load(open("demo/sample_messages.json", encoding="utf-8")):
    r = httpx.post("http://localhost:8000/v1/analyze", json={"platform": m["platform"], "text": m["text"], "links": m["links"]}).json()
    ok = "✅" if r.get("risk_level") == m["expected"] else "❌"
    print(ok, m["id"], m["expected"], "→", r.get("risk_level"), r.get("risk_score"), r.get("category"))
EOF
```

---

## 8. Quy trình làm việc theo mốc (ghép skill vào `document.md` mục 14)

| Mốc | Việc chính | Skill dùng | Prompt mẫu cho agent |
|---|---|---|---|
| **M0** | Tạo khung repo theo mục 2–7 file này | `writing-plans` → `executing-plans`, `ponytail` | *"Đọc AGENTS.md, document/document.md và document/codebase.md. Dùng `writing-plans` lập kế hoạch tạo toàn bộ khung repo theo codebase.md mục 2, rồi `executing-plans` làm từng bước. Sau mỗi phần chạy test/typecheck."* |
| **M0** | Backlog → GitHub Issues | `setup-matt-pocock-skills` + `to-tickets` | *"/setup-matt-pocock-skills"* (một lần), rồi *"/to-tickets document/document.md mục 14.3 — mỗi ticket có tiêu chí hoàn thành và nhãn P0/P1."* |
| **M1** | Logic server P0 (preprocess, rules, url_checker, fusion) | `test-driven-development` | *"Làm BE-04 theo TDD: viết test cho các luật trong codebase.md 5.13 trước, chạy thấy FAIL, rồi mới code."* |
| **M1** | Adapter Discord, Telegram | `systematic-debugging` | *"Đây là HTML bong bóng tin Telegram Web K (đã ẩn danh): … Lưu thành fixture, cập nhật SELECTORS, viết test parse. Nếu test fail, dùng `systematic-debugging` tìm nguyên nhân trước khi sửa."* |
| **M1** | Badge, popup | `frontend-design` | *"Dùng `frontend-design` tinh chỉnh badge và popover (codebase.md 4.24–4.25): dễ đọc với người lớn tuổi, tương phản đủ, không vỡ bố cục trang chat."* |
| **M2** | Baseline, deploy HTTPS | `devops-engineer` (tuỳ chọn) | *"Build Docker theo codebase.md 5.19 (không OCR), deploy lên Hugging Face Spaces, kiểm tra /health."* |
| **M3** | PhoBERT → ONNX, Safe Browsing, WHOIS | `executing-plans` | *"Chạy finetune_transformer.py trên Kaggle theo 6.10, xuất ONNX, cập nhật HF_MODEL_REPO, chạy lại golden test."* |
| **M4–M5** | OCR/QR, Zalo, Messenger, options, feedback | `systematic-debugging`, `frontend-design` | — |
| **Mỗi PR** | Kiểm tra bảo mật & chất lượng | `security-and-hardening`, `code-review-and-quality` | *"Dùng `security-and-hardening` rà diff: SSRF khi mở link rút gọn, CORS, log có lộ nội dung tin nhắn không, innerHTML với dữ liệu động."* |
| **Trước khi báo xong** | Cổng nghiệm thu | `verification-before-completion` | *"Chạy toàn bộ: `npm test`, `npm run compile`, `pytest -q`, `ruff check`, script demo 7.2. Báo kết quả thật."* |
| **Cuối phiên** | Ghi tiến độ | `handoff` | *"/handoff <phiên sau làm gì>"*, rồi *"Chép đã xong, đang dở, blocker, bước tiếp theo vào PROGRESS.md."* |

---

## 9. Lệnh khởi động & kiểm tra

```bash
# 0. Một lần cho cả repo
# Cài skill: chạy các lệnh ở agent/hackathon_skills.md mục 1A (và 1B nếu cần)
git rm --cached .DS_Store

# 1. Server
cd server
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
cp .env.example .env
pytest -q && ruff check app tests
uvicorn app.main:app --reload --port 8000          # http://localhost:8000/docs

# 2. Baseline (cần training/data/processed/*.csv)
cd .. && pip install -r training/requirements.txt
python training/scripts/clean.py && python training/scripts/split.py
python training/scripts/train_baseline.py          # → server/models/baseline.joblib

# 3. Extension
cd extension && cp .env.example .env && npm install
npm test && npm run compile
npm run dev                                         # WXT mở Chrome có nạp extension
npm run build && npm run zip                        # bản demo: .output/*.zip

# 4. Kiểm tra end-to-end
curl -s localhost:8000/health
python demo/send_samples.py   # (lưu đoạn script ở 7.2 thành file này)
```

> Khi chưa có dữ liệu, server vẫn khởi động được: `/health` báo `model_loaded: false`, `/v1/analyze` vẫn phân tích link/ảnh, còn tin chỉ có văn bản trả `503 MODEL_NOT_READY`. Muốn thử ngay, tạo vài chục dòng trong `training/data/raw/seed.csv` theo `template.csv` rồi chạy bước 2.

---

## 10. Definition of Done theo từng phần

**Extension**
- [ ] `npm test` và `npm run compile` sạch lỗi
- [ ] Adapter có fixture ẩn danh trong `tests/fixtures/` và ngày kiểm tra trong `SELECTORS`
- [ ] Không chèn badge vào tin của chính mình (khi `scanOwnMessages = false`)
- [ ] Server tắt → badge xám, trang chat vẫn dùng bình thường
- [ ] Không có `innerHTML` với dữ liệu từ server

**Server**
- [ ] `pytest -q` và `ruff check` sạch lỗi; golden test không giảm
- [ ] Log không chứa `text`, `ocr_text`, URL đầy đủ
- [ ] Mã lỗi và schema khớp `document.md` mục 7
- [ ] Docker build chạy được, `/health` OK

**Model**
- [ ] `MODEL_CARD.md` điền đủ; F1 ≥ 0.85 trên test (chỉ dữ liệu thật)
- [ ] `preprocess_config.json` và `model_version.txt` có trong thư mục model
- [ ] Sai lệch INT8 so với PyTorch < 0.02

---

## 11. Nhật ký thay đổi
| Ngày | Phiên bản | Nội dung |
|---|---|---|
| 12/12/2026 | 1.0 | Khởi tạo codebase blueprint theo `document.md` v1.0 và `agent/RECOMMENDED_SKILLS.md` |
