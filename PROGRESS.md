# PROGRESS — cập nhật cuối mỗi phiên (sau `/handoff`)

## Mốc hiện tại
M1 — Luồng end-to-end Discord/Telegram → server → badge

## Phân công
| Nhóm | Người | Phụ trách | Thư mục |
|---|---|---|---|
| 1 — Model | 2 người | Dữ liệu, baseline, viSoBERT → ONNX (xem `document/ke-hoach-ml-2-nguoi.md`) | `training/` |
| 2 — Ứng dụng | A | Server FastAPI, OCR/QR, deploy, nối với nhóm model | `server/` |
| 2 — Ứng dụng | B | Chrome Extension, kiểm thử thủ công, demo | `extension/`, `demo/` |

## Đã xong
- [x] document/document.md, document/codebase.md
- [x] Khung codebase đầy đủ (`extension/`, `server/`, `training/`, `demo/`, `docs/adr/`, `AGENTS.md`, `CLAUDE.md`)
- [x] Server chạy chế độ **rules-only** khi chưa có model: không trả 503, vẫn phân tích bằng luật + kiểm tra link
      → B test được extension ngay mà không phải chờ nhóm model
- [x] Golden test (`server/tests/test_golden.py`) tự chạy khi có model trong `server/models/`
- [x] Extension không thử lại khi server trả 503; trang cài đặt mở thành tab riêng
- [x] **Chốt kiến trúc: client mỏng, server quyết định** (ADR 004). Đã cập nhật document.md v2.0, codebase.md, AGENTS.md

## Đang làm
- [ ] A + B — **triển khai code theo ADR 004** (code mẫu đã kiểm thử nằm trong `document/codebase.md` mục 4–5):
      A: BE-13 chuẩn hoá chống lách, BE-14 trích link từ văn bản, BE-15 cache + rate limit 300/phút
      B: EXT-06 bỏ `content/prefilter/`, chỉ lấy href, hàng đợi 3 request, Shadow DOM `closed`, kiểm tra serverUrl
- [ ] A — BE-05 url_checker (danh sách đen thật), BE-03 nạp baseline khi nhóm model giao — `feat/BE-xx-...`
- [ ] B — kiểm tra selector Discord và Telegram trên trang thật, lưu fixture — `feat/EXT-xx-...`

- [x] Thử nghiệm phát hiện ảnh AI (CLIP ViT-B/16 + linear probe). GenImage AUC 0.994; với ảnh ChatGPT/Gemini vs ảnh
      thật VN: ngưỡng 0.711 giữ báo nhầm 5%, bắt được ~50–57%. Dùng làm tín hiệu phụ. ONNX FP32 ~100 ms/ảnh CPU.
      Báo cáo: `document/ai-image-detection-report.md`. **Chưa tích hợp server** (P2, sau OCR/QR).

## Blockers
- (none)

## Điểm đồng bộ
- **A → nhóm model (GẤP):** `PREPROCESS_VERSION` lên `"2"` (thêm `normalize_text`). Model train trên bản 1 phải train lại.
- A ↔ nhóm model: nhóm model dùng **`server/app/services/preprocess.py`** (không viết bản riêng). File giao: `model.onnx`/`model.int8.onnx`, tokenizer, `preprocess_config.json`, `labels.json`, `model_version.txt` (hoặc `baseline.joblib`).
- A → B: URL server sau khi deploy.
- B → nhóm model: tin bị nhầm khi test (báo nhầm / bỏ sót).

## Bước tiếp theo
1. B: soi DOM thật Discord + Telegram, cập nhật `SELECTORS`, thêm fixture vào `extension/tests/fixtures/`
2. A: nhận `baseline.joblib` từ nhóm model → chạy `pytest tests/test_golden.py`
3. A: Dockerfile + deploy HTTPS (BE-07)

## Ghi chú cho phiên sau
- Selector DOM đã kiểm tra: (nền tảng — ngày — người)
- Chưa có model: `/health` báo `model_loaded: false`, `/v1/analyze` trả `model_version: "rules-only"`. Ở chế độ này tin lừa đảo chỉ có chữ chỉ lên tới "Đáng ngờ".
