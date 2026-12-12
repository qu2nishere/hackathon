# Đồng bộ model giữa nhóm huấn luyện và server (Hugging Face Hub)

Phiên bản 1.0 — 12/12/2026. Liên quan: `document.md` mục 8.1, 8.5, 8.9, 8.12, 9.9, 13.

## 1. Nguyên tắc

- **Repo HF là nơi duy nhất trao đổi model:** `morex3/scamshield-vi-model`. Không gửi file model qua chat hay Drive.
- **Mỗi bản model = một commit + một tag** (`v1`, `v3`…). Server ghim theo tag (`HF_MODEL_REVISION`), nên người huấn
  luyện đẩy thử lên `main` cũng không làm đổi model của server.
- **Mỗi bản có `manifest.json`** ghi phiên bản model, `preprocess_version`, `sklearn_version`, commit git và metrics
  của chính bản đó. Server đọc manifest lúc khởi động và cảnh báo khi lệch.
- **Tải và nạp là hai bước riêng.** Mặc định server không gọi mạng khi khởi động (`HF_DOWNLOAD_ON_START=false`), chỉ
  nạp file trong `server/models/`. Tải về bằng `scripts/pull_model.py`. Tải lỗi không bao giờ chặn việc nạp file có sẵn.

```
Kaggle/Colab ──export_onnx.py──▶ publish_model.py ──(commit + tag v3)──▶ HF Hub
                                                                          │
server/scripts/pull_model.py --revision v3 ◀──────────────────────────────┘
        │  (chỉ tải file đổi, bỏ model_fp32.onnx)
        ▼
server/models/ ──TextClassifier.load()──▶ /health: model_loaded, model_version
```

## 2. Phía server (người A)

### 2.1. Cài đặt lần đầu
Cách nhanh nhất (đồng đội mới clone repo): một lệnh làm hết các bước bên dưới rồi chạy server.
```bash
run/run_server.sh                   # macOS/Linux (chạy từ thư mục gốc repo)
run\run_server.bat                  # Windows (hoặc nhấp đúp file trong thư mục run)
```
Tuỳ chọn: `--no-pull` (không tải lại model), `--setup` (chỉ cài + tải, không chạy server), biến `PORT` để đổi cổng.
Script không ghi đè `.env` đã có; tải model lỗi thì vẫn chạy server (dùng file có sẵn hoặc rules-only).

Làm từng bước bằng tay:
```bash
cd server && source .venv/bin/activate
pip install -r requirements.txt          # scikit-learn 1.8 cho khớp baseline.joblib
cp .env.example .env                     # nếu chưa có
python scripts/pull_model.py             # tải repo/tag trong .env vào ./models rồi thử nạp
```
Kết quả mong đợi: danh sách file, manifest, dòng `OK: server sẽ nạp '...-int8'` kèm điểm của một tin lừa đảo mẫu.
Mục `CẢNH BÁO` (nếu có) phải được xử lý hoặc báo nhóm model.

### 2.2. Cấu hình `.env`
| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `HF_MODEL_REPO` | `morex3/scamshield-vi-model` | Repo model |
| `HF_MODEL_REVISION` | trống (= `main`) | Tag cần dùng, vd `v3`. Khi đã có tag thì luôn điền |
| `HF_TOKEN` | trống | Token **Read**, chỉ cần khi repo private. Không commit |
| `HF_AUTO_UPDATE_MINUTES` | `0` (`.env.example`: `10`) | >0: server kiểm tra HF mỗi N phút; có commit mới thì tải (ghim đúng commit đó), nạp và **đổi model ngay, không cần khởi động lại**. Bản mới nạp lỗi thì giữ model cũ. Lần kiểm tra đầu chạy ngay sau khi khởi động |
| `HF_DOWNLOAD_ON_START` | `false` | `true` = tải/cập nhật mỗi lần khởi động (dùng khi đĩa máy chủ không giữ file giữa các lần chạy) |
| `MODEL_DIR` / `BASELINE_PATH` | `./models`, `./models/baseline.joblib` | Nơi chứa model |
| `MODEL_BACKEND` | `auto` | `auto`/`onnx`: ONNX trước, lỗi thì baseline. `baseline`: baseline trước, lỗi thì ONNX. `ensemble`: trung bình có trọng số của cả hai, thiếu một bên thì dùng bên còn lại |
| `ENSEMBLE_ONNX_WEIGHT` | `0.5` | Trọng số của ONNX khi `MODEL_BACKEND=ensemble` (0–1) |
| `ONNX_PRECISION` | `int8` | `int8` nạp `model.onnx`; `fp32` nạp `model_fp32.onnx` (tải bằng `pull_model.py --fp32`, ~390 MB) |

### 2.3. Xem nhóm model đã đẩy gì lên
```bash
python scripts/model_status.py        # tag, 5 commit gần nhất, bản server đang cấu hình và bản trên máy này
```
Trên web: trang repo → tab **Files and versions** → **History** (danh sách commit), ô chọn nhánh/tag phía trên
danh sách file. Muốn thấy hoạt động mới trên trang chủ HF: đăng nhập và **Follow** tài khoản `morex3`.

### 2.4. Đổi sang bản mới
**Mặc định (đang dùng):** `HF_MODEL_REVISION` để trống + `HF_AUTO_UPDATE_MINUTES=10` → server tự theo commit mới nhất
trên `main`, chậm nhất 10 phút sau khi nhóm model đẩy. Log: `model_update_found` → `model_updated <cũ> -> <mới>`.
Không cần làm gì thêm. Muốn **ghim** một bản (vd khi demo): đặt tag vào `HF_MODEL_REVISION`, hoặc `HF_AUTO_UPDATE_MINUTES=0`.

Đổi tay theo tag:
1. Nhóm model báo tag mới (vd `v3`).
2. Sửa `.env`: `HF_MODEL_REVISION=v3`.
3. `python scripts/pull_model.py` → khởi động lại server → `GET /health` → `pytest -q tests/test_golden.py`.
4. Quay lại bản cũ: đặt lại tag cũ và chạy lại bước 3.

### 2.5. Đọc log khi khởi động
| Log | Nghĩa |
|---|---|
| `loaded onnx model version=visobert-scam-v1.0-int8 file=model.onnx` | Đang dùng viSoBERT INT8 |
| `loaded baseline model version=tfidf-baseline-v1` | Đang dùng TF-IDF (do chọn hoặc do ONNX lỗi) |
| `onnx_load_failed` | ONNX hoặc tokenizer lỗi, đã chuyển sang baseline |
| `baseline_load_failed` | Không mở được `baseline.joblib` (thường do lệch scikit-learn) |
| `model_mismatch preprocess_version ...` | Model train với tiền xử lý khác server → phải train lại |
| `model_mismatch sklearn_version ...` | Lệch scikit-learn → cài đúng bản hoặc train lại baseline |
| `hf_download_failed` | Không tải được (mạng, tag sai, token) — server dùng file có sẵn |
| `no text model available` | Chạy chế độ rules-only |

Nhãn `model_version` trong `/health` lấy phần tên từ manifest (hoặc `model_version.txt`) và **đuôi `-int8`/`-fp32` theo
nội dung file ONNX thực sự được nạp** (có phép lượng tử hoá `MatMulInteger`/`DynamicQuantizeLinear` hay không), không
theo tên file hay file text.

### 2.6. Docker
`Dockerfile` copy `server/models/` vào image (bỏ `model_fp32.onnx` qua `.dockerignore`). Hai cách:
```bash
# A. Tải sẵn trên máy rồi build
python scripts/pull_model.py && docker build -t scamshield-server .
# B. Tải trong lúc build (repo public)
docker build --build-arg HF_MODEL_REPO=morex3/scamshield-vi-model --build-arg HF_MODEL_REVISION=v3 \
  -t scamshield-server .
```
Repo private: dùng cách A (không truyền token qua `--build-arg` vì token sẽ nằm trong lịch sử image).

## 3. Phía người huấn luyện

Hướng dẫn từng bước dành riêng cho nhóm model: `document/model_connect.md`.

### 3.1. Trước khi đẩy
- `git pull` để train với đúng `server/app/services/preprocess.py`; `PREPROCESS_VERSION` hiện là `"2"`.
- Baseline phải lưu bằng **scikit-learn 1.8.x** (bản server đang ghim). Đổi bản thì báo người làm server.
- `export_onnx.py` xuất `model.onnx` (INT8) và `model_fp32.onnx`; xem `onnx_verify.json` — nếu `parity_passed: false`
  thì ghi rõ khi báo, server có thể chọn `ONNX_PRECISION=fp32`.
- File metrics phải là metrics **của đúng bản đang đẩy**.

### 3.2. Đẩy một bản
```bash
# kiểm tra trước, không cần mạng
python training/scripts/publish_model.py --onnx-dir training/outputs/visobert_v3_onnx \
  --baseline training/outputs/baseline.joblib --model-version visobert-scam-v3 \
  --metrics training/outputs/final_test_metrics.json --tag v3 --dry-run
# đẩy thật (cần token Write: `hf auth login` hoặc biến HF_TOKEN)
python training/scripts/publish_model.py ... --tag v3
```
Script tạo `manifest.json`, đẩy tất cả trong **một commit**, xoá file model/metadata cũ không còn dùng **ở thư mục gốc**
(giữ `README.md`, `.gitattributes` và các thư mục con như `ai_image/`), rồi gắn tag. Tag đã tồn tại thì báo lỗi; dùng `--force-tag` nếu thật sự muốn dời tag.
Sau đó nhắn người làm server: tag mới + tóm tắt metrics.

### 3.3. `manifest.json` (schema 1)
```json
{
  "schema": 1,
  "model_version": "visobert-scam-v3",
  "baseline_version": "tfidf-baseline-v1",
  "tag": "v3",
  "preprocess_version": "2",
  "segment": false,
  "onnx_files": {"int8": "model.onnx", "fp32": "model_fp32.onnx"},
  "sklearn_version": "1.8.0",
  "onnxruntime_version": "1.29.0",
  "transformers_version": "…",
  "int8_parity_passed": true,
  "git_commit": "46308cd",
  "created_at": "2026-12-12T09:00:00+00:00",
  "files": ["baseline.joblib", "model.onnx", "…"],
  "metrics": { "…": "nội dung file --metrics" }
}
```
`model_version` không kèm đuôi `-int8`/`-fp32`; server tự thêm theo file được nạp. Bản cũ chưa có manifest: server
đọc tạm `model_version.txt`, `preprocess_version.txt` và `sklearn_version` trong `metrics_baseline.json`.

## 4. Phân quyền
- Chủ repo vào **Settings** của repo (hoặc tạo Organization chung trên HF) để thêm thành viên.
- Server dùng token **Read**, người huấn luyện dùng token **Write**. Token chỉ để trong `.env` / biến môi trường.
- Theo dõi bản mới: tab **Files and versions** → **History**, hoặc `python scripts/model_status.py` (mục 2.3).

## 5. Chiều ngược lại: dữ liệu từ server cho nhóm model (bước sau)
Tin bị nhận nhầm và phản hồi "Báo sai" (`server/feedback/*.jsonl`) có thể đẩy lên một repo **dataset private**
(vd `morex3/scamshield-feedback`, `repo_type="dataset"`). File này chỉ chứa nội dung tin khi người dùng cho phép
(`feedbackIncludeText`); còn lại chỉ có hash và nhãn (`AGENTS.md`, mục quyền riêng tư).

## 6. Tình trạng repo lúc viết (12/12/2026)
- 17:30: `main` @ `092f7f0` có viSoBERT v3 **FP32 đặt tên `model.onnx`** (390 MB) và baseline_v3. **Chưa có tag và chưa
  có `manifest.json`** → server để `HF_MODEL_REVISION` trống (dùng `main`) cho tới khi có tag. Chi tiết: `model_connect.md` mục 8.
- `model_version.txt` ghi `visobert-scam-v1.0-fp32` dù `model.onnx` là INT8; server đã tự sửa nhãn thành `-int8`.
- `onnx_verify.json`: INT8 lệch tối đa 0.033 (> 0.02).
- `final_test_metrics.json` chấm `baseline_v3`/`visobert_v3`, chưa chắc khớp model v1 trên repo → không dùng số này
  khi trình bày; lấy kết quả `tests/test_golden.py` của chính model đang chạy.
