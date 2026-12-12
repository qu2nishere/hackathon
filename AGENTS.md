# AGENTS.md — Luật dự án ScamShield

## Bối cảnh
Hệ thống cảnh báo lừa đảo qua tin nhắn gồm 3 phần: Chrome Extension (WXT + TS + React) đọc DOM của
Zalo/Messenger/Instagram/Discord Web → Server FastAPI chạy model ONNX + luật + kiểm tra link + OCR/QR →
Model PhoBERT/viSoBERT huấn luyện OFFLINE trên Kaggle. Server KHÔNG gọi Kaggle khi chạy.

**Kiến trúc: client mỏng, server quyết định** (`docs/adr/004-server-side-decision.md`). Extension gửi mọi tin
nhắn đến (văn bản gốc) và chỉ hiển thị kết quả. Mọi logic nhận diện chỉ nằm ở server.

## Đọc trước khi làm
1. `document/document.md` — đặc tả, hợp đồng API (mục 7) là ranh giới giữa các phần.
2. `document/codebase.md` — cấu trúc thư mục, nội dung khởi tạo từng file.
3. `PROGRESS.md` — việc đang làm dở.

## Lệnh
- Extension: `cd extension && npm install && npm run dev` | test: `npm test` | typecheck: `npm run compile`
- Server: `cd server && source .venv/bin/activate && uvicorn app.main:app --reload --port 8000`
  | test: `pytest -q` | lint: `ruff check app tests`
- Server một lệnh (cài + tải model + chạy): `run/run_server.sh` (Windows: `run\run_server.bat`) | thêm `--ocr` để cài đọc chữ trong ảnh (Mac: nhấp đúp `run/run_server_ocr.command`)
- Model: `cd server && python scripts/model_status.py` (xem bản trên HF) | `python scripts/pull_model.py` (tải từ HF theo `.env`) | đẩy model: `training/scripts/publish_model.py` — xem `document/model-sync.md`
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
- **Extension KHÔNG chứa logic nhận diện**: không từ khoá, không chấm điểm, không chuẩn hoá văn bản, không regex
  tìm link trong văn bản. Chỉ được bỏ qua tin theo điều kiện không dựa trên nội dung (`document.md` mục 6.6).
- Mọi xử lý văn bản ở server bắt đầu bằng `normalize_text` (chống lách). Thêm ca lách mới → thêm vào
  `server/tests/test_evasion.py`. Đổi `preprocess.py` → tăng `PREPROCESS_VERSION` và báo nhóm model.

## Quy trình
- Việc lớn: `writing-plans` → `executing-plans`. Lỗi: `systematic-debugging`. Trước khi báo xong:
  `verification-before-completion` (chạy test + typecheck + lint).
- Cuối phiên: gọi `/handoff`, rồi chép tiến độ vào `PROGRESS.md`.
- Commit: Conventional Commits (`feat(ext): ...`, `fix(server): ...`), nhánh `feat/<mã-issue>-<mô-tả>`.

## Ưu tiên
P0 trước (Discord, Instagram, baseline TF-IDF, luật, URL checker, deploy). P1 sau (PhoBERT, OCR/QR,
Zalo, Messenger). Khi chưa rõ, xem `document.md` mục 17.2 (phương án mặc định).
