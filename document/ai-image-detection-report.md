# Báo cáo: Phát hiện ảnh do AI tạo bằng CLIP + Linear Probe

> **Phạm vi:** thử nghiệm offline (chưa tích hợp vào server). Kiến thức nền: [clip_linear_probe_summary.md](clip_linear_probe_summary.md).
> **Ngày chạy:** 2026-12-12 · **Phần cứng:** laptop RTX 3050 4 GB, chạy hoàn toàn cục bộ.

## 1. Tóm tắt

| Chỉ số (tập test, ảnh đã nén kiểu chat) | Giá trị |
|---|---|
| AUC | **0.994** |
| Tỉ lệ bắt được ảnh AI (TPR) | **94%** |
| Báo nhầm ảnh thật (FPR) | 2.3% (ngưỡng chọn cho FPR ≤ 2% trên val) |
| AUC khi gặp generator **chưa từng thấy** | 0.975 – 0.998 (thấp nhất: Wukong, Midjourney) |
| Thời gian chạy ONNX FP32 trên CPU | ~96 ms/ảnh |

Kết luận ngắn: đóng băng CLIP ViT-B/16 và chỉ train một lớp logistic regression đã đủ phân biệt ảnh thật / ảnh AI trên
GenImage, kể cả với generator lạ. Train trên ảnh **đã bị nén như khi đi qua Zalo/Messenger + extension** là yếu tố
quan trọng nhất. Kết quả có thể **lạc quan hơn thực tế** do thiên lệch của dataset (mục 6).

## 2. Vì sao chọn cách này

- **Không fine-tune CLIP.** Linear probe giữ nguyên CLIP, chỉ học ~500 tham số. Theo UnivFD (Ojha et al., 2023), cách
  này tổng quát hoá sang generator mới tốt hơn so với train/fine-tune mạng CNN.
- **Ảnh server nhận được không phải ảnh gốc.** Nền tảng chat nén lại; extension co cạnh dài về ≤ 1280 px và nén JPEG
  chất lượng 0.8 → 0.65 → 0.5 (`document.md` mục 6.8). EXIF và C2PA gần như luôn mất trước khi tới server, nên
  không dùng làm tín hiệu.

## 3. Dữ liệu

- **Nguồn:** [Tiny-GenImage](https://huggingface.co/datasets/TheKernel01/Tiny-GenImage) (bản rút gọn của GenImage,
  giấy phép CC BY-NC-SA 4.0). Lấy 2/4 shard của tập `validation` (≈ 0.9 GB) do giới hạn băng thông.
- **Quy mô:** 3.499 ảnh = 1.749 ảnh thật (ImageNet) + 7 generator × 250 ảnh: ADM, BigGAN, GLIDE, Midjourney, SD15,
  VQDM, Wukong. Không có SD14 trong 2 shard đã lấy.
- **Chia tập:** 70 / 15 / 15 theo từng generator, cố định (theo chỉ số ảnh).

| Tập | Ảnh thật | Ảnh AI |
|---|---|---|
| train | 1.227 | 1.246 |
| val | 261 | 252 |
| test | 261 | 252 |

Ảnh nằm ở `training/data/raw/ai_image/` (không commit).

## 4. Quy trình

```
Tiny-GenImage (parquet) ──► prepare_ai_images.py ──► ảnh + manifest.jsonl
CLIP ViT-B/16 gốc của OpenAI ──► convert_openai_clip.py ──► CLIPVisionModelWithProjection
                                         │
ảnh ──► chat_degrade (mô phỏng nén chat) ──► clip_preprocess (numpy) ──► CLIP đóng băng ──► vector 512 chiều (chuẩn hoá L2)
                                                                                    │
                     StandardScaler + LogisticRegression ◄──────────────────────────┘
                                         │
                     chọn ngưỡng FPR ≤ 2% trên val ──► đánh giá ──► xuất ONNX (CLIP + probe gộp 1 file)
```

1. **Chuẩn bị dữ liệu** (`prepare_ai_images.py`): tải từng shard parquet, tách ảnh, xoá shard để tiết kiệm ổ đĩa. Có
   thể chạy tiếp từ chỗ dừng.
2. **Lấy model CLIP** (`convert_openai_clip.py`): Hugging Face Hub chặn IP (HTTP 429) nên tải checkpoint gốc của OpenAI
   (`openaipublic.azureedge.net`, kiểm tra SHA-256 khớp), chuyển sang định dạng `transformers`. Kiểm tra: cosine
   similarity với model gốc = 0.999999.
3. **Mô phỏng ảnh chat** (`chat_degrade` trong `ai_image_common.py`): 70% nén JPEG 70–95 (nền tảng nén) → co cạnh dài
   về 1280/1024/720/512 → nén JPEG 80/65/50 (extension). Áp dụng **cho cả hai lớp**, để model không học mẹo
   "PNG = AI, JPEG = thật".
4. **Tiền xử lý** (`clip_preprocess`): viết bằng Pillow + numpy, dùng chung cho train và server. Đã đối chiếu với
   `CLIPImageProcessor`: sai khác tối đa 0.03 (1–2 mức xám).
5. **Trích feature**: mỗi ảnh train lấy 2 phiên bản nén ngẫu nhiên; val/test 1 phiên bản cố định. fp16 trên GPU,
   ~15 giây cho 513 ảnh.
6. **Train probe**: `StandardScaler` + `LogisticRegression(class_weight="balanced")`, chọn `C` theo AUC trên val
   (chọn được `C = 0.03`).
7. **Chọn ngưỡng**: ngưỡng xác suất sao cho ≤ 2% ảnh thật trên val bị báo nhầm → `threshold = 0.721`. Ưu tiên ít báo
   nhầm vì cảnh báo sai làm người dùng mất tin tưởng.
8. **Xuất ONNX**: gộp CLIP vision + chuẩn hoá L2 + scaler + probe thành một lớp `Linear`, đầu vào `pixel_values`
   (B×3×224×224), đầu ra `p_ai`.

## 5. Kết quả

### 5.1. Độ chính xác và độ bền với nén

Probe train trên ảnh đã nén kiểu chat, test ở nhiều điều kiện:

| Điều kiện test | AUC | TPR | FPR | Accuracy |
|---|---|---|---|---|
| **Nén kiểu chat (giống thực tế)** | **0.994** | **0.940** | 0.023 | 0.959 |
| JPEG q95 | 0.963 | 0.813 | 0.038 | 0.889 |
| JPEG q80 | 0.994 | 0.952 | 0.023 | 0.965 |
| JPEG q65 | 0.992 | 0.917 | 0.015 | 0.951 |
| JPEG q50 | 0.991 | 0.929 | 0.023 | 0.953 |
| Ảnh gốc, không nén | 0.921 | 0.643 | 0.038 | 0.805 |

### 5.2. Có cần train trên ảnh đã nén không? (ablation)

| Cách train | AUC trên ảnh gốc | AUC trên ảnh nén kiểu chat |
|---|---|---|
| Train trên ảnh gốc | 0.971 | 0.977 |
| **Train trên ảnh nén kiểu chat** | 0.921 | **0.994** |

→ Train trên ảnh đã nén cho kết quả tốt hơn ở đúng điều kiện server gặp. Đổi lại, model kém hơn với ảnh gốc, nhưng
server không bao giờ nhận ảnh gốc.

### 5.3. Theo từng generator (test, ảnh nén kiểu chat)

| Generator | TPR |
|---|---|
| BigGAN, GLIDE, VQDM | 0.972 |
| ADM | 0.944 |
| Midjourney, Wukong | 0.917 |
| SD15 | 0.889 |

### 5.4. Gặp generator lạ (leave-one-generator-out)

Bỏ hẳn một generator khỏi tập train/val, test trên ảnh thật + ảnh của generator đó:

| Generator chưa thấy | AUC | TPR | FPR |
|---|---|---|---|
| GLIDE | 0.998 | 0.972 | 0.023 |
| BigGAN | 0.997 | 0.972 | 0.023 |
| VQDM | 0.996 | 0.917 | 0.027 |
| ADM | 0.991 | 0.861 | 0.023 |
| SD15 | 0.990 | 0.861 | 0.023 |
| Midjourney | 0.979 | **0.694** | 0.015 |
| Wukong | 0.975 | 0.889 | 0.015 |

→ AUC vẫn ≥ 0.975 với mọi generator chưa thấy. Midjourney khó nhất: cùng mức báo nhầm, chỉ bắt được 69%.

### 5.5. File ONNX

| Bản | AUC (300 ảnh test) | Lệch so với PyTorch | CPU | Dung lượng |
|---|---|---|---|---|
| **FP32** `server/models/ai_image.onnx` | 0.998 | 7e-6 | ~96 ms/ảnh | 345 MB |
| INT8 `server/models/ai_image.int8.onnx` | 0.986 | tới 0.93 | ~43 ms/ảnh | 87 MB |

**Đề xuất dùng FP32.** Lượng tử hoá INT8 làm sai đáng kể một số ảnh, trong khi FP32 vẫn nằm trong ngân sách ≤ 5 giây
cho ảnh (G2). Ngưỡng và thông tin kiểm tra nằm trong `server/models/ai_image_meta.json`.

## 6. Hạn chế

- **Thiên lệch dataset:** ảnh thật toàn là JPEG ImageNet ~500 px; ảnh AI là PNG vuông 256 hoặc 1024 px. `chat_degrade`
  xoá được khác biệt định dạng nhưng **không xoá được khác biệt kích thước/độ nét gốc**, nên model có thể đang tận
  dụng "đường tắt" này. Xem *Fake or JPEG?* (Grommelt et al., 2024).
- **Dữ liệu nhỏ** (3.499 ảnh, 7 generator, generator đời cũ). Chưa có ảnh từ Flux, Midjourney bản mới, GPT-image,
  Gemini…
- **Chưa thử với ảnh người dùng Việt Nam thật:** ảnh chụp màn hình, ảnh giấy tờ, meme. Đây là nơi dễ báo nhầm nhất.
- **Ảnh AI ≠ lừa đảo.** Khi tích hợp, chỉ nên coi đây là tín hiệu phụ, cộng điểm khi đi kèm tín hiệu khác.
- Kết quả là **xác suất**, không phải bằng chứng.

## 7. Tái lập

```bash
python -m venv training/.venv
training/.venv/Scripts/pip install torch torchvision --index-url https://download.pytorch.org/whl/cu128
training/.venv/Scripts/pip install "transformers>=4.41" "scikit-learn==1.5.*" pillow numpy huggingface_hub pyarrow onnx onnxruntime

# 1. Dữ liệu (~450 MB/shard; mặc định 4 shard validation)
training/.venv/Scripts/python training/scripts/prepare_ai_images.py --shards \
  data/validation-00000-of-00004.parquet data/validation-00001-of-00004.parquet

# 2. CLIP (khi Hugging Face bị chặn; nếu không, script train tự tải openai/clip-vit-base-patch16)
curl -o training/data/raw/clip_openai/ViT-B-16.pt \
  https://openaipublic.azureedge.net/clip/models/5806e77cd80f8b59890b7e101eabd078d9fb84e6937f9e85e4ecb61988df416f/ViT-B-16.pt
training/.venv/Scripts/python training/scripts/convert_openai_clip.py training/data/raw/clip_openai/ViT-B-16.pt

# 3. Trích feature → train → đánh giá → xuất ONNX
training/.venv/Scripts/python training/scripts/train_ai_image.py all
```

Kết quả: `training/outputs/ai_image/report.md`, `report.json`, `head.json`; model: `server/models/ai_image*.onnx`.

| File | Vai trò |
|---|---|
| `training/scripts/ai_image_common.py` | `chat_degrade`, `clip_preprocess`, đường dẫn |
| `training/scripts/prepare_ai_images.py` | Tải shard, tách ảnh, tạo manifest |
| `training/scripts/convert_openai_clip.py` | Chuyển checkpoint OpenAI → transformers |
| `training/scripts/train_ai_image.py` | `extract` / `train` / `export` / `all` |

## 8. Bước tiếp theo

1. **Tích hợp server:** `server/app/services/ai_image.py` (dùng lại `clip_preprocess`), thêm trường
   `ai_generated_probability` vào `image_analysis` và mã lý do `IMAGE_AI_GENERATED`, **cập nhật `document.md` mục 7
   cùng PR**.
2. **Kiểm tra báo nhầm** trên 100–200 ảnh chat thật của nhóm (ảnh chụp màn hình, ảnh giấy tờ).
3. **Bổ sung dữ liệu** generator mới và ảnh thật đa dạng kích thước để giảm thiên lệch.
4. Nếu còn thời gian: thử ViT-L/14 hoặc fine-tune 2 block cuối, chỉ giữ nếu AUC khi gặp generator lạ tăng.

## Tài liệu tham khảo

- Radford et al., 2021 — CLIP. · Ojha et al., 2023 — UnivFD.
- Zhu et al., 2023 — GenImage: A Million-Scale Benchmark for Detecting AI-Generated Image.
- Grommelt et al., 2024 — Fake or JPEG? Revealing Common Biases in Generated Image Detection Datasets.
