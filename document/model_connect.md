# Hướng dẫn cho nhóm Model: đồng bộ model với server qua Hugging Face

Phiên bản 1.0 — 12/12/2026 · Dành cho: người huấn luyện model (nhóm 1) · Người nhận phía server: A (nhóm 2)
Tài liệu kỹ thuật đầy đủ cho cả hai phía: `document/model-sync.md`.

---

## 1. Tóm tắt trong 30 giây

1. Train như bình thường (`train_baseline.py`, `train_visobert.py`, `export_onnx.py`).
2. Đẩy lên Hugging Face **chỉ bằng** `training/scripts/publish_model.py`, kèm một **tag** mới (`v2`, `v3`…).
3. Nhắn người làm server: *tag mới + tóm tắt metrics*. Server đổi `HF_MODEL_REVISION=<tag>` và tự tải về.

Không gửi file model qua Zalo/Drive, không kéo-thả file trên web HF, không đẩy đè bản đang dùng mà không có tag mới.

```
train_*.py ─▶ export_onnx.py ─▶ publish_model.py ──(1 commit + tag vN)──▶ HF: morex3/scamshield-vi-model
                                                                              │
                         server: HF_MODEL_REVISION=vN → scripts/pull_model.py ◀┘
```

> **Quan trọng (từ 12/12/2026 17:45):** server đang chạy chế độ **tự cập nhật theo `main`** (`HF_AUTO_UPDATE_MINUTES=10`).
> Mọi thứ đẩy lên `main` sẽ được server tải và dùng **trong vòng 10 phút**, không ai cần làm gì. Vì vậy:
> - Mỗi lần đẩy phải là một bản **hoàn chỉnh, đã kiểm tra** (model + tokenizer + metadata trong **một commit**).
>   Đẩy nhiều commit lẻ thì server có thể lấy một trạng thái nửa vời ở giữa.
> - Bản thử nghiệm: đẩy sang nhánh khác hoặc repo khác, không đẩy lên `main`.
> - Server tự nhận ra `model.onnx` là INT8 hay FP32 bằng cách đọc file, nên đặt tên sai không làm hỏng server,
>   nhưng giữ đúng quy ước vẫn tốt hơn (INT8 nhẹ hơn khoảng 3 lần — 134 MB so với 390 MB — và thường chạy nhanh hơn trên CPU).

## 2. Vì sao phải theo quy trình này

| Vấn đề đã gặp | Quy trình xử lý |
|---|---|
| Server tải `main` nên mỗi lần đẩy thử là server đổi model | Server ghim theo **tag**; `main` có đổi cũng không ảnh hưởng |
| `baseline.joblib` lưu bằng scikit-learn 1.8, server cài 1.5 → không mở được | `manifest.json` ghi `sklearn_version`, server cảnh báo khi lệch; hai bên cùng ghim **1.8.x** |
| `model_version.txt` ghi `-fp32` nhưng `model.onnx` là INT8 | Tên phiên bản không kèm đuôi; server tự thêm `-int8`/`-fp32` theo file được nạp |
| File metrics trên repo chấm bản v3 trong khi model là v1 | Metrics được nhúng vào `manifest.json` cùng commit với model |

## 3. Chuẩn bị (làm một lần)

### 3.1. Quyền trên repo
- Repo: `https://huggingface.co/morex3/scamshield-vi-model`. Người đẩy phải là chủ repo hoặc được thêm làm thành viên
  (Settings của repo, hoặc chuyển repo vào một Organization chung).
- Tạo token **Write**: huggingface.co → Settings → Access Tokens → *Create new token* → loại **Write**.
- Đăng nhập trên máy sẽ chạy lệnh đẩy (chọn một):
  ```bash
  hf auth login                 # huggingface_hub mới
  huggingface-cli login         # bản cũ
  export HF_TOKEN=hf_xxx        # hoặc biến môi trường (Kaggle: Add-ons → Secrets → HF_TOKEN)
  ```
  Không commit token, không dán token vào notebook công khai.

### 3.2. Môi trường
```bash
git pull                                    # BẮT BUỘC: lấy đúng server/app/services/preprocess.py
pip install -r training/requirements.txt    # scikit-learn 1.8.x, huggingface_hub, onnxruntime
python -c "import sklearn; print(sklearn.__version__)"   # phải là 1.8.x
```
`publish_model.py` import `preprocess.py` của server để ghi `PREPROCESS_VERSION`, nên cần chạy trong bản clone đầy đủ
của repo (có cả thư mục `server/`). Train trên Kaggle thì tải thư mục output về máy rồi đẩy, hoặc `git clone` repo
ngay trong notebook.

## 4. Quy tắc bắt buộc trước khi đẩy

- [ ] Đã `git pull`; dữ liệu train đi qua `training/scripts/preprocess.py` (bọc `clean_text` của server), **không**
      viết bản tiền xử lý riêng. `PREPROCESS_VERSION` hiện là `"2"`.
- [ ] Baseline lưu bằng **scikit-learn 1.8.x**. Muốn đổi bản → báo người làm server trước (hai bên phải cùng đổi).
- [ ] ONNX xuất bằng `export_onnx.py` (đặt tên file đúng chuẩn: `model.onnx` = INT8, `model_fp32.onnx` = FP32).
      Server tự đọc file để biết INT8 hay FP32, nhưng giữ đúng tên thì `ONNX_PRECISION` mới chọn được bản mong muốn.
- [ ] Xem `onnx_verify.json`: nếu `parity_passed: false` thì ghi rõ khi báo server (server có thể chọn chạy FP32).
- [ ] File metrics truyền vào `--metrics` là metrics **của đúng bản đang đẩy** (không dùng file của lần train khác).
- [ ] Mỗi lần đẩy dùng **tag mới**, tăng dần: `v2`, `v3`, … (`v1` là bản đang có trên repo).
- [ ] Tên phiên bản theo mẫu `visobert-scam-v<major>[.<minor>]`, **không** kèm `-int8`/`-fp32`.

## 5. Các bước đẩy một bản model

### 5.1. Train và xuất (như hiện tại)
```bash
# Baseline TF-IDF
python training/scripts/train_baseline.py --train training/data/processed/train.csv \
  --val training/data/processed/val.csv --out-dir training/outputs/baseline_v3

# viSoBERT (thường chạy trên Kaggle GPU) rồi xuất ONNX
python training/scripts/train_visobert.py --train ... --val ... --out-dir training/outputs/visobert_v3
python training/scripts/export_onnx.py --model-dir training/outputs/visobert_v3/best_model \
  --val training/data/processed/val.csv --out-dir training/outputs/visobert_v3_onnx
```
Đường dẫn chỉ là ví dụ; dùng đúng thư mục output của bạn.

### 5.2. Kiểm tra trước (không cần mạng, không upload)
```bash
python training/scripts/publish_model.py \
  --onnx-dir training/outputs/visobert_v3_onnx \
  --baseline training/outputs/baseline_v3/baseline.joblib \
  --model-version visobert-scam-v3 \
  --metrics training/outputs/final_test_metrics.json \
  --tag v3 --dry-run
```
Script in ra `manifest.json` sẽ được tạo và danh sách file kèm dung lượng. Kiểm tra:
- `preprocess_version` = `"2"`, `sklearn_version` bắt đầu bằng `1.8`.
- Có `model.onnx` (~130 MB), `tokenizer.json`, `config.json`, `labels.json`, `baseline.joblib`.
- `int8_parity_passed` đúng như `onnx_verify.json`.

Tuỳ chọn hay dùng:

| Tham số | Khi nào dùng |
|---|---|
| `--no-fp32` | Không đẩy `model_fp32.onnx` (~390 MB) để upload nhanh hơn. Khi đó server không thể chọn chạy FP32 |
| chỉ `--baseline` (bỏ `--onnx-dir`) | Chỉ cập nhật baseline |
| `--repo <org>/<tên>` | Đẩy sang repo khác (mặc định `morex3/scamshield-vi-model`) |
| `--force-tag` | Dời một tag đã tồn tại sang commit mới. **Tránh dùng**: server đang ghim tag đó sẽ đổi model mà không ai biết |

### 5.3. Đẩy thật
Chạy lại đúng lệnh trên, **bỏ** `--dry-run`. Script sẽ:
1. Tạo `manifest.json` (phiên bản model, `preprocess_version`, `sklearn_version`, bản onnxruntime/transformers,
   commit git, thời điểm, danh sách file, metrics).
2. Đẩy tất cả file trong **một commit**, đồng thời xoá các file model/metadata cũ không còn trong bản mới — **chỉ ở
   thư mục gốc** (giữ `README.md`, `.gitattributes` và mọi thư mục con như `ai_image/` của model CLIP nhận diện ảnh AI).
3. Gắn tag (`v3`) vào đúng commit đó.

Kết thúc sẽ thấy: `Đã đẩy morex3/scamshield-vi-model @ v3 (...)`.

### 5.4. Tự kiểm tra bản vừa đẩy bằng code của server
```bash
cd server
python scripts/pull_model.py --revision v3 --model-dir /tmp/check_v3
```
Cần thư viện của server (`pip install -r server/requirements.txt`, nên dùng môi trường ảo riêng).
Phải thấy `OK: server sẽ nạp 'visobert-scam-v3-int8'` và **không có** mục `CẢNH BÁO`. Có cảnh báo → sửa rồi đẩy tag mới
(`v3.1`), không dời tag.

### 5.5. Báo cho người làm server
Gửi một tin theo mẫu:
```
Model mới: tag v3 (morex3/scamshield-vi-model)
- viSoBERT INT8 + baseline TF-IDF, preprocess v2, scikit-learn 1.8.x
- Test: F1 viSoBERT = ..., baseline = ...; hard-negative FPR = ...
- INT8 parity: đạt / không đạt (max diff ...)
- Ghi chú: ...
```
Phía server: đặt `HF_MODEL_REVISION=v3` trong `server/.env`, chạy `python scripts/pull_model.py`, khởi động lại server và
chạy `pytest -q tests/test_golden.py`. Muốn quay lại bản cũ chỉ cần đặt lại tag cũ.

## 6. Hợp đồng file giữa model và server

| File | Bắt buộc | Server dùng để |
|---|---|---|
| `manifest.json` | Có (script tự tạo) | Phiên bản, kiểm tra lệch `preprocess_version` / `sklearn_version` |
| `model.onnx` | Có (nếu dùng viSoBERT) | Model INT8, nạp mặc định |
| `model_fp32.onnx` | Không | Nạp khi server đặt `ONNX_PRECISION=fp32` |
| `tokenizer.json`, `tokenizer_config.json`, `config.json` | Có (đi cùng ONNX) | `AutoTokenizer.from_pretrained` |
| `labels.json` | Có | Lớp 1 = `scam` (đầu ra `logits[:, 1]`) |
| `preprocess_config.json` | Có | `segment: false` với viSoBERT |
| `baseline.joblib` | Nên có | Model dự phòng khi ONNX lỗi, hoặc khi server chọn `MODEL_BACKEND=baseline` |
| metrics `*.json` | Nên có | Lưu cùng commit để ai cũng biết bản này đạt bao nhiêu |

Ràng buộc kỹ thuật phía server (đừng đổi nếu chưa báo):
- Đầu vào ONNX: `input_ids`, `attention_mask` (int64), độ dài tối đa **256** token, cắt bên phải.
- Đầu ra: `logits` 2 lớp, server lấy `softmax(logits)[1]` làm `scam_probability`.
- Văn bản đưa vào model đã qua `clean_text` (chữ thường, che URL/tiền/SĐT/STK thành `urltoken`, `moneytoken`,
  `phonetoken`, `accounttoken`, mở rộng teencode). Đổi logic này = tăng `PREPROCESS_VERSION` = train lại.
- Model 2 đầu (thêm đầu phân loại `category`) là P1: cần thêm `labels.json` dạng `{"category": [...]}` và báo server.

## 7. Lỗi thường gặp

| Hiện tượng | Nguyên nhân | Cách xử lý |
|---|---|---|
| `401` / `403` khi đẩy | Chưa đăng nhập hoặc token chỉ có quyền Read | Tạo token **Write**, đăng nhập lại |
| `Tag ... already exists` | Tag đã dùng | Dùng tag mới (`v3.1`); chỉ dùng `--force-tag` khi đã thống nhất với server |
| `ModuleNotFoundError: app` | Chạy ngoài bản clone repo | Chạy trong repo có thư mục `server/` |
| `Không thấy file .onnx` | Sai `--onnx-dir` | Trỏ tới thư mục `--out-dir` của `export_onnx.py` |
| `429 Too Many Requests` | Bị giới hạn lượt gọi khi chưa đăng nhập / mạng dùng chung | Đăng nhập token, đợi vài phút |
| Server báo `model_mismatch sklearn_version` | Baseline lưu bằng bản scikit-learn khác 1.8 | Train lại baseline với 1.8.x |
| Server báo `model_mismatch preprocess_version` | Train trên code cũ | `git pull`, train lại |
| Server báo `onnx_load_failed` | Thiếu tokenizer/config hoặc ONNX hỏng | Kiểm tra lại bằng `pull_model.py` (mục 5.4) |

## 8. Tình trạng hiện tại của repo (12/12/2026, 17:30)

- `main` @ `092f7f0`: *Upload visobert-scam-v3.0-fp32 ONNX (val F1=0.9412, test F1=0.9038, no-accent F1=0.8679)*,
  cùng baseline_v3 (test F1=0.9412). Đẩy tay, **chưa có tag và `manifest.json`** → server đang tải từ `main`.
- `model.onnx` hiện là bản **FP32** (390 MB, không có phép lượng tử hoá), khác quy ước `model.onnx` = INT8.
  `model_fp32.onnx` vẫn là bản của commit v1. Server đã tự nhận ra và gắn nhãn `visobert-scam-v3.0-fp32`.
- Cần làm ở lần đẩy tới: dùng `publish_model.py` với tag (`v3`), thư mục `--onnx-dir` là output của `export_onnx.py`
  để `model.onnx` = INT8 (nhanh, ~130 MB) và `model_fp32.onnx` = FP32 của **cùng** phiên bản.

Liên hệ phía server: A (nhóm 2). Mọi thay đổi về định dạng file, tiền xử lý hoặc phiên bản thư viện → báo trước khi đẩy.
