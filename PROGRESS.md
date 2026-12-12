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

- [x] EXT-02/06/07/08/09 — gửi văn bản gốc và href, giới hạn 3 yêu cầu, dùng chung kết quả cho yêu cầu trùng, băm toàn bộ ảnh. Cache phiên chỉ giữ kết quả rút gọn và vị trí link, bỏ URL, ảnh, OCR và QR. Shadow DOM đóng.
- [x] Side Panel chỉ yêu cầu xem trước từ tab đang hoạt động. Bản cũ có cài đặt mode cần đồng ý lại và bật bảo vệ. Địa chỉ server phải dùng HTTPS, ngoại trừ HTTP trên localhost.
- [x] BE-13/14 — tiền xử lý v2, trích link dạng chữ và gộp với href. Giới hạn mặc định 300 yêu cầu/phút.
- [x] 12/12/2026 — Vitest 29 đạt, TypeScript và build Chrome MV3 đạt (extension/dist). Pytest 75 đạt, 1 golden test bỏ qua vì thiếu model trong server/models. Ruff đạt. Extension chưa cấu hình lint riêng.

- [x] 12/12/2026 — Vùng quét cố định 50 tin mới nhất + vạch xanh `ui/scanStartLine.ts` (bỏ kéo/dịch cửa sổ của `windowBar`). Observer chỉ gửi lại tin khi nội dung đổi (hết vòng quét liên tục do avatar/reaction). Messenger: nhận ra tin của mình khi nhãn ẩn "Bạn đã gửi" không phải heading. Vitest 33 đạt.

- [x] 12/12/2026 — Đồng bộ model qua HF Hub (`document/model-sync.md`). Server tách tải/nạp model, ghim tag `HF_MODEL_REVISION`, đọc `manifest.json`, chọn `MODEL_BACKEND`/`ONNX_PRECISION`, nhãn `-int8`/`-fp32` theo file được nạp; `scripts/pull_model.py`; Dockerfile copy `models/`; scikit-learn 1.8. Nhóm model có `training/scripts/publish_model.py`. Pytest 121 đạt, 2 bỏ qua; Ruff đạt.

- [x] 12/12/2026 17:45 — Server **tự cập nhật model** theo commit mới nhất trên `main` (`HF_AUTO_UPDATE_MINUTES=10`, `app/services/model_updater.py`), đổi model không cần restart, bản lỗi thì giữ bản cũ. Nhận diện INT8/FP32 bằng nội dung file ONNX (repo đang để FP32 v3 dưới tên `model.onnx`). `scripts/model_status.py`. Pytest 168 đạt.

## Đang làm
- [ ] A — chạy `python scripts/pull_model.py` trên máy (môi trường của Claude bị chặn huggingface.co), xác nhận `/health` và `tests/test_golden.py`.
- [ ] A — BE-15 cache server theo hash, loại dữ liệu nhạy cảm.
- [ ] A — BE-05 url_checker (danh sách đen thật), BE-03 nạp baseline khi nhóm model giao — `feat/BE-xx-...`
- [ ] B — kiểm tra selector Discord và Telegram trên trang thật, lưu fixture — `feat/EXT-xx-...`

- [x] Thử nghiệm phát hiện ảnh AI (CLIP ViT-B/16 + linear probe), train trên GenImage + ảnh chụp + banner quảng cáo.
      Ngưỡng 0.891 (báo nhầm ≤ 5% ảnh thật, ~1% banner thật): bắt được ~49–64% ảnh chụp AI, ~48–54% banner AI
      (ChatGPT/Gemini). Dùng làm tín hiệu phụ. ONNX FP32 ~93 ms/ảnh CPU. Báo cáo: `document/ai-image-detection-report.md`.
      **Chưa tích hợp server** (P2, sau OCR/QR).

## Blockers
- (none)

## Điểm đồng bộ
- **Nhóm model → A:** đẩy bản mới bằng `training/scripts/publish_model.py` (có `manifest.json` + tag `vN`), baseline lưu bằng scikit-learn 1.8.x, metrics phải đúng bản đang đẩy. Repo hiện (v1) chưa có tag/manifest; `model_version.txt` ghi nhầm `-fp32`.
- **A ↔ nhóm model:** chốt dùng viSoBERT hay baseline khi demo (`MODEL_BACKEND`); theo `final_test_metrics.json` baseline v3 báo nhầm ít hơn.
- **A → nhóm model (GẤP):** `PREPROCESS_VERSION` lên `"2"` (thêm `normalize_text`). Model train trên bản 1 phải train lại.
- A ↔ nhóm model: nhóm model dùng **`server/app/services/preprocess.py`** (không viết bản riêng). File giao: `model.onnx`/`model.int8.onnx`, tokenizer, `preprocess_config.json`, `labels.json`, `model_version.txt` (hoặc `baseline.joblib`).
- A → B: URL server sau khi deploy.
- B → nhóm model: tin bị nhầm khi test (báo nhầm / bỏ sót).

## Bước tiếp theo
1. B: soi DOM thật Discord + Telegram, cập nhật `SELECTORS`, thêm fixture vào `extension/tests/fixtures/`
2. A: nhận `baseline.joblib` từ nhóm model → chạy `pytest tests/test_golden.py`
3. A: Dockerfile + deploy HTTPS (BE-07)

## Ghi chú cho phiên sau
- 12/12/2026 — Codex kiểm thử bằng DOM mô phỏng cho Telegram K/A, Discord và Messenger. Chưa kiểm tra trên trang thật. Discord mặc định bỏ qua tin khi không xác định được tài khoản hoặc tác giả. Cần kiểm tra tên hiển thị và biệt danh trên từng máy chủ Discord.
- Nạp extension/dist trong Chrome, chạy server cùng phiên bản, xác nhận lại quyền, bật bảo vệ trong Side Panel. Kiểm tra tin ngắn, link dạng chữ, ảnh tải muộn, tin của mình, đổi cuộc trò chuyện, rút quyền và mất kết nối.
- Chưa có model: `/health` báo `model_loaded: false`, `/v1/analyze` trả `model_version: "rules-only"`. Ở chế độ này tin lừa đảo chỉ có chữ chỉ lên tới "Đáng ngờ".
