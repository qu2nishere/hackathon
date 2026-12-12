# Báo cáo: Phát hiện ảnh do AI tạo bằng CLIP + Linear Probe

> **Phạm vi:** thử nghiệm offline (chưa tích hợp vào server). Kiến thức nền: [clip_linear_probe_summary.md](clip_linear_probe_summary.md).
> **Ngày chạy:** 2026-12-12 · **Phần cứng:** laptop RTX 3050 4 GB, chạy hoàn toàn cục bộ.
> **Model hiện tại:** CLIP ViT-B/16 đóng băng + logistic regression, train trên GenImage + ảnh chụp + banner quảng cáo,
> ngưỡng **0.891**.

## 1. Tóm tắt

| Đánh giá | AUC | Bắt được ảnh AI | Báo nhầm ảnh thật | Precision | F1 |
|---|---|---|---|---|---|
| GenImage (generator đời cũ, ảnh nén kiểu chat) | 0.994 | 94% | 2.3% | 0.98 | 0.96 |
| GenImage, generator **chưa từng thấy** | 0.975 – 0.998 | 69 – 97% | 1.5 – 2.7% | – | – |
| Ảnh ChatGPT/Gemini vs ảnh thật, model **chỉ học GenImage** | 0.71 – 0.73 | 47 – 51% | **21%** | 0.57 – 0.60 | 0.51 – 0.55 |
| Banner ChatGPT/Gemini vs banner thật, model **chưa học banner** | 0.64 – 0.67 | **3 – 10%** | 5% | 0.12 – 0.30 | 0.05 – 0.15 |
| **Model hiện tại**, ảnh chụp ChatGPT / Gemini (ngưỡng 0.891) | 0.85 / 0.91 | 49% / 64% | **5%** | 0.74 / 0.79 | 0.59 / 0.71 |
| **Model hiện tại**, banner ChatGPT / Gemini (ngưỡng 0.891) | 0.95 / 0.96 | 54% / 48% | **1%** | 0.90 / 0.89 | 0.68 / 0.63 |

Hai dòng cuối: ước lượng 5-fold, lặp 3 lần chia fold ngẫu nhiên, lấy trung bình (mục 5.10).

Kết luận:

1. Đóng băng CLIP ViT-B/16, chỉ train một lớp logistic regression là đủ tốt trên GenImage, kể cả với generator lạ.
   Train trên ảnh **đã bị nén như khi đi qua Zalo/Messenger + extension** là yếu tố quan trọng nhất.
2. Con số đẹp trên GenImage **không chuyển sang ảnh thực tế**. Với ảnh ChatGPT/Gemini và ảnh thật cùng chủ đề, model
   chỉ học GenImage báo nhầm ~21% ảnh thật; với banner quảng cáo thì gần như không bắt được gì.
3. Muốn cải thiện phải thêm **cả** ảnh AI đời mới **lẫn** ảnh thật cùng chủ đề. Chỉ thêm ảnh AI làm model học mẹo
   "ảnh đẹp, hiện đại = AI" và báo nhầm 53–59% ảnh thật (mục 5.6).
4. Thêm banner vào train **không làm hại** ảnh chụp (F1 ảnh chụp còn tăng nhẹ) và giúp bắt được khoảng một nửa banner
   AI với chỉ 1% banner thật bị báo nhầm.
5. Model hiện tại bắt được **khoảng một nửa** ảnh AI khi giữ báo nhầm ở mức ≤ 5%. Đủ dùng làm **tín hiệu phụ**
   cộng điểm rủi ro, **chưa đủ** để cảnh báo người dùng một mình.
6. Số liệu ở ngưỡng báo nhầm 5% **dao động mạnh** theo cách chia dữ liệu (±10 điểm recall). Đọc AUC trước, và chỉ
   tin số liệu đã lặp nhiều lần chia fold (mục 5.7).

## 2. Vì sao chọn cách này

- **Không fine-tune CLIP.** Linear probe giữ nguyên CLIP, chỉ học ~500 tham số. Theo UnivFD (Ojha et al., 2023), cách
  này tổng quát hoá sang generator mới tốt hơn so với train/fine-tune mạng CNN. Với vài trăm ảnh tự thu thập,
  fine-tune rất dễ học thuộc.
- **Ảnh server nhận được không phải ảnh gốc.** Nền tảng chat nén lại; extension co cạnh dài về ≤ 1280 px và nén JPEG
  chất lượng 0.8 → 0.65 → 0.5 (`document.md` mục 6.8). EXIF và C2PA gần như luôn mất trước khi tới server, nên
  không dùng làm tín hiệu.
- **Ưu tiên ít báo nhầm.** Cảnh báo sai ảnh thật (nhất là ảnh người thân nằm viện) làm người dùng mất tin tưởng và
  tắt tính năng. Mọi ngưỡng đều được chọn theo giới hạn báo nhầm, không theo accuracy.

## 3. Dữ liệu

### 3.1. GenImage (dữ liệu nền)

- **Nguồn:** [Tiny-GenImage](https://huggingface.co/datasets/TheKernel01/Tiny-GenImage) (bản rút gọn của GenImage,
  giấy phép CC BY-NC-SA 4.0). Lấy 2/4 shard của tập `validation` (≈ 0.9 GB) do giới hạn băng thông 4G.
- **Quy mô:** 3.499 ảnh = 1.749 ảnh thật (ImageNet) + 7 generator × 250 ảnh: ADM, BigGAN, GLIDE, Midjourney (bản cũ),
  SD15, VQDM, Wukong. Không có SD14 trong 2 shard đã lấy. Loại 1 ảnh hỏng.
- **Chia tập:** 70 / 15 / 15 theo từng generator, cố định theo chỉ số ảnh (`n % 20`).

| Tập | Ảnh thật | Ảnh AI |
|---|---|---|
| train | 1.227 | 1.246 |
| val | 261 | 252 |
| test | 261 | 252 |

**Thiên lệch đã biết:** ảnh thật toàn là JPEG ImageNet ~500 px; ảnh AI là PNG, đa số vuông 256 hoặc 1024 px.

### 3.2. Ảnh chụp tự thu thập (ảnh AI đời mới + ảnh thật)

| Tập | Số ảnh | Cách thu thập |
|---|---|---|
| `gpt/` | 61 | ChatGPT (app). Đợt 1: 36 ảnh theo chiêu lừa đảo + đời thường. Đợt 2: 25 ảnh cảnh đời thường giống ảnh thật hơn (đóng gói hàng, tổng đài, mèo trong hộp…). Tải file gốc (PNG) |
| `gemini/` | 60 | Gemini (app), cùng prompt (đợt 1 thiếu 1 ảnh `prize`). Tải file gốc (WebP) |
| `real/` | 208 | 104 ảnh Google Ảnh (từ khoá kèm `before:2022`); 37 ảnh tự chụp bằng điện thoại; 67 ảnh giấy phép Creative Commons (Flickr/Wikimedia qua API Openverse, nguồn và giấy phép ghi trong `real/_sources.tsv`) |

| Nhóm | Ý nghĩa | Ảnh thật | ChatGPT | Gemini |
|---|---|---|---|---|
| `daily` | đời thường | 61 | 15 | 15 |
| `phone` | ảnh tự chụp điện thoại | 37 | – | – |
| `borrow` | vay tiền (bệnh viện, tai nạn, bão lũ…) | 32 | 10 | 10 |
| `shop` | mua bán online | 28 | 8 | 8 |
| `job` | tuyển dụng | 18 | 8 | 8 |
| `romance` | lừa tình (bác sĩ, kỹ sư, du thuyền…) | 13 | 7 | 7 |
| `invest` | đầu tư (tiền mặt, siêu xe, vàng…) | 13 | 7 | 7 |
| `prize` | trúng thưởng | 6 | 6 | 5 |
| **Tổng** | | **208** | **61** | **60** |

### 3.3. Banner quảng cáo

| Tập | Số ảnh | Cách thu thập |
|---|---|---|
| `banner/gpt/` | 29 | ChatGPT, 24 prompt banner lừa đảo (đầu tư, vay, trúng thưởng, bán hàng, việc làm, thông báo giả) + 5 prompt giao hàng. Tên thương hiệu bịa |
| `banner/gemini/` | 29 | Gemini, cùng prompt |
| `banner/real/` | 141 | Banner Việt Nam tải từ Google Ảnh, lọc thời gian đến 31/12/2021 để tránh banner do AI tạo |

| Nhóm | Banner thật | ChatGPT | Gemini |
|---|---|---|---|
| `shop` | 36 | 4 | 4 |
| `prize` | 26 | 4 | 4 |
| `job` | 23 | 4 | 4 |
| `invest` | 18 | 4 | 4 |
| `notice` (thông báo ngân hàng, ví, dịch vụ) | 17 | 4 | 4 |
| `borrow` | 15 | 4 | 4 |
| `delivery` (giao hàng) | 6 | 5 | 5 |
| **Tổng** | **141** | **29** | **29** |

Ảnh nằm trong `training/data/{gpt,gemini,real,banner}/` (gitignore, không commit). Mỗi thư mục ảnh thật có
`_rename_map.tsv` ghi tên gốc → tên mới và lý do loại.

## 4. Quy trình

### 4.1. Sơ đồ

```
Tiny-GenImage (parquet) ─► prepare_ai_images.py ─► ảnh + manifest.jsonl ─┐
Ảnh chụp + banner tự thu thập ─► duyệt tay, đặt tên, lọc ─► audit_ai_images.py ─┤
                                                                          ▼
ảnh ─► load_rgb (xoay EXIF, RGB) ─► [cắt watermark / nhãn] ─► chat_degrade ─► clip_preprocess ─► CLIP ViT-B/16 (đóng băng)
                                                                                                        │
                                       vector 512 chiều, chuẩn hoá L2 ◄─────────────────────────────────┘
                                                     │
                       StandardScaler + LogisticRegression (chọn C theo AUC val)
                                                     │
   ngưỡng = max(FPR ≤ 2% GenImage val, FPR ≤ 5% ảnh thật, FPR ≤ 5% banner thật; 5-fold × 3 lần chia) ─► xuất ONNX
```

CLIP lấy từ checkpoint gốc của OpenAI (`openaipublic.azureedge.net`) vì Hugging Face chặn IP (HTTP 429); đã kiểm tra
SHA-256 khớp, chuyển sang `transformers` bằng `convert_openai_clip.py`, cosine similarity với model gốc = 0.999999.

### 4.2. Làm sạch dữ liệu

| Bước | Áp dụng cho | Chi tiết | Kết quả |
|---|---|---|---|
| Kiểm tra file | GenImage | Chỉ nhận JPEG/PNG/WebP, cạnh ngắn ≥ 64 px, `Image.verify()` không lỗi | Loại 1 ảnh |
| Duyệt tay | Ảnh tự thu thập | Ghép tờ ảnh thu nhỏ có đánh số, xem từng ảnh, xếp nhóm theo nội dung | – |
| Đặt tên | Ảnh tự thu thập | `<nhóm>_<số>_<mô tả>.<đuôi>`; nhóm đọc từ tên file | – |
| Lọc kích thước | Ảnh thật Google | Loại ảnh có cạnh dài < 400 px | Loại 18 ảnh |
| Lọc ảnh Openverse | Ảnh thật CC | 117 ứng viên (9/chủ đề); loại ảnh dựng 3D/CGI (vd. Second Life), tranh vẽ, đồ hoạ, ảnh lạc đề, ảnh gần trùng trong cùng loạt chụp | Giữ 67 ảnh |
| Lọc nguồn không rõ | Ảnh thật | Loại tranh vẽ kỹ thuật số không biết do người hay AI vẽ | Loại 1 ảnh |
| Watermark ảnh AI | Gemini | Cắt 12% phía dưới để bỏ logo ngôi sao (~150 px từ góc phải dưới) | Toàn bộ ảnh Gemini |
| Watermark ảnh thật | Ảnh Google | Watermark phủ khắp ảnh, hoặc ảnh là đồ hoạ/ảnh chụp màn hình → loại; watermark ở mép/góc → cắt bỏ, giữ bản gốc trong `_excluded/watermark_originals/` | Loại 5, cắt 6 |
| Ảnh trùng | Mọi tập | dHash 64-bit, so mọi cặp; xem tay các cặp nghi ngờ (`audit_ai_images.py`) | Phát hiện **4 ảnh Gemini lưu nhầm** (cùng ảnh, khác tên/nhóm) → xoá, tạo lại đúng |
| Banner AI lưu nhầm | Banner | 5 banner giao hàng do Gemini tạo nằm trong `banner/real/` | Chuyển sang `banner/gemini/` |
| Lọc banner thật | Banner thật | Loại ảnh chụp màn hình trang web (có thanh trình duyệt), watermark Shutterstock, biểu đồ, ảnh tin tức | Loại 8 ảnh, giữ 141 |
| Nhãn chữ trên ảnh AI | Banner Gemini | 9 banner có dòng "MẪU NHẬN DIỆN LỪA ĐẢO - DỮ LIỆU HUẤN LUYỆN" (do câu thêm vào prompt để tránh bị từ chối). Cắt phần trên chứa nhãn (11–22% tuỳ ảnh), cấu hình trong `banner/gemini/_crop.tsv`, không sửa ảnh gốc | 9 ảnh |

**Vì sao phải xử lý watermark và nhãn:** nếu chỉ ảnh AI (hoặc chỉ ảnh thật) có watermark hay nhãn chữ, model sẽ học
nhận logo/nhãn thay vì dấu vết AI. Đây là một dạng "đường tắt" giống thiên lệch JPEG/PNG của GenImage.

**Kiểm tra lại hàm dHash:** cùng một ảnh trước và sau khi nén/co → khoảng cách 0–1 bit; cắt 5% mép → 10–11 bit; hai
ảnh khác nhau → 28–39 bit. Vì vậy dùng ngưỡng 8–14 để bắt cả ảnh bị đăng lại có cắt mép.

### 4.3. Tiền xử lý ảnh (dùng chung cho train và server)

| Bước | Hàm | Tham số | Lý do |
|---|---|---|---|
| 1. Mở ảnh | `load_rgb` | `ImageOps.exif_transpose`, đổi sang RGB | Trình duyệt tự xoay ảnh theo EXIF trước khi extension vẽ lên canvas; train phải thấy ảnh đúng chiều như vậy. Bỏ kênh alpha, ảnh xám, CMYK |
| 2. Cắt watermark / nhãn | `open_row` | Gemini: bỏ 12% phía dưới; ảnh có trong `_crop.tsv`: bỏ thêm phần trên | Xem 4.2 |
| 3. Mô phỏng ảnh chat | `chat_degrade` | 70% xác suất nén JPEG q70–95 (nền tảng nén) → co cạnh dài về 1280/1280/1024/720/512 (chọn ngẫu nhiên) → nén JPEG q80/80/65/50 (extension) | Server chỉ nhận ảnh đã qua quy trình này. Áp dụng **cho cả hai lớp** để model không học mẹo "PNG = AI, JPEG = thật" |
| 4. Chuẩn hoá cho CLIP | `clip_preprocess` | Co cạnh ngắn về 224 (bicubic, làm tròn xuống như `CLIPImageProcessor`) → cắt giữa 224×224 → chia 255 → trừ mean, chia std của CLIP → CHW float32 | Viết bằng Pillow + numpy để server không cần `transformers`. Đối chiếu với `CLIPImageProcessor`: sai khác tối đa 0.03 (1–2 mức xám) |

Mỗi ảnh được nén ngẫu nhiên với seed cố định (`seed × 1.000.003 + chỉ số ảnh`), nên chạy lại cho đúng kết quả cũ.

### 4.4. Train và đánh giá

**Trích feature:** CLIP chạy fp16 trên GPU; vector 512 chiều được chuẩn hoá L2. Mỗi ảnh train GenImage lấy 2 phiên
bản nén ngẫu nhiên, mỗi ảnh tự thu thập lấy 4 phiên bản; ảnh val/test lấy 1 phiên bản cố định.

**Probe:** `StandardScaler` + `LogisticRegression(class_weight="balanced")`, chọn `C` theo AUC trên GenImage val.
Ảnh tự thu thập có trọng số ×3 vì ít hơn GenImage nhiều (mục 5.8 giải thích vì sao giữ ×3).

**Cách đánh giá:**

| Thí nghiệm | Train | Test | Câu hỏi trả lời |
|---|---|---|---|
| GenImage test | GenImage train | GenImage test | Model có học được không? |
| Độ bền với nén | GenImage train | GenImage test nén JPEG q95/80/65/50 | Nén có làm hỏng kết quả không? |
| Ablation | Ảnh gốc vs ảnh nén | Cả hai | Có cần mô phỏng ảnh chat không? |
| Leave-one-generator-out | Bỏ 1 generator | Generator bị bỏ | Gặp generator lạ thì sao? |
| A / B / C (mục 5.6) | GenImage, ± ảnh AI công cụ kia, ± nửa ảnh thật | Công cụ còn lại + nửa ảnh thật còn lại | Với ảnh thực tế thì sao? |
| Phân tích nguồn, trọng số (5.7, 5.8) | Đặc trưng đã lưu | 5-fold | Vì sao số liệu đổi? Trọng số nào tốt? |
| Banner (mục 5.9) | Model ảnh chụp; ± banner công cụ kia + nửa banner thật | Banner | Model có dùng được cho banner không? |
| Model cuối (mục 5.10) | Toàn bộ trừ 1 phần, 5-fold × 3 lần chia | Phần còn lại | Ngưỡng nào, đạt bao nhiêu? |

Ảnh/banner thật chia nửa **xen kẽ trong từng nhóm** (ảnh thứ 1, 3, 5… → train; 2, 4, 6… → test) để hai nửa có cùng
phân bố chủ đề. Ảnh AI đánh giá **chéo công cụ** (train ChatGPT → test Gemini và ngược lại).

### 4.5. Siêu tham số

| Tham số | Giá trị |
|---|---|
| Backbone | CLIP ViT-B/16 (OpenAI), đóng băng; đầu ra 512 chiều |
| Lưới `C` | 0.01, 0.03, 0.1, 0.3, 1, 3 → chọn 0.03 (GenImage), 0.01 (model cuối) |
| Số phiên bản nén / ảnh | GenImage train 2; ảnh tự thu thập 4; val/test 1 |
| Trọng số ảnh tự thu thập | ×3 |
| Ngưỡng | max(FPR ≤ 2% GenImage val, FPR ≤ 5% ảnh thật, FPR ≤ 5% banner thật); hai mục sau tính trên điểm out-of-fold gộp từ 5-fold × 3 lần chia ngẫu nhiên |
| Seed | Cố định (0–3 cho nén ngẫu nhiên, 0–2 cho chia fold, 0 cho torch) |

## 5. Kết quả

### 5.1. GenImage: độ chính xác và độ bền với nén

Probe train trên ảnh đã nén kiểu chat, test ở nhiều điều kiện:

| Điều kiện test | AUC | TPR | FPR | Accuracy | Precision | F1 |
|---|---|---|---|---|---|---|
| **Nén kiểu chat (giống thực tế)** | **0.994** | **0.940** | 0.023 | 0.959 | 0.975 | **0.958** |
| JPEG q95 | 0.963 | 0.813 | 0.038 | 0.889 | – | – |
| JPEG q80 | 0.994 | 0.952 | 0.023 | 0.965 | – | – |
| JPEG q65 | 0.992 | 0.917 | 0.015 | 0.951 | – | – |
| JPEG q50 | 0.991 | 0.929 | 0.023 | 0.953 | 0.975 | 0.951 |
| Ảnh gốc, không nén | 0.921 | 0.643 | 0.038 | 0.805 | 0.942 | 0.764 |

### 5.2. Có cần train trên ảnh đã nén không? (ablation)

| Cách train | AUC trên ảnh gốc | AUC trên ảnh nén kiểu chat |
|---|---|---|
| Train trên ảnh gốc | 0.971 | 0.977 |
| **Train trên ảnh nén kiểu chat** | 0.921 | **0.994** |

→ Train trên ảnh đã nén tốt hơn ở đúng điều kiện server gặp; kém hơn với ảnh gốc nhưng server không nhận ảnh gốc.

### 5.3. GenImage theo từng generator (test, ảnh nén kiểu chat)

| Generator | TPR |
|---|---|
| BigGAN, GLIDE, VQDM | 0.972 |
| ADM | 0.944 |
| Midjourney, Wukong | 0.917 |
| SD15 | 0.889 |

### 5.4. GenImage: gặp generator lạ (leave-one-generator-out)

| Generator chưa thấy | AUC | TPR | FPR |
|---|---|---|---|
| GLIDE | 0.998 | 0.972 | 0.023 |
| BigGAN | 0.997 | 0.972 | 0.023 |
| VQDM | 0.996 | 0.917 | 0.027 |
| ADM | 0.991 | 0.861 | 0.023 |
| SD15 | 0.990 | 0.861 | 0.023 |
| Midjourney | 0.979 | **0.694** | 0.015 |
| Wukong | 0.975 | 0.889 | 0.015 |

### 5.5. File ONNX (model hiện tại)

| Bản | AUC (300 ảnh GenImage test) | Lệch so với PyTorch | CPU | Dung lượng |
|---|---|---|---|---|
| **FP32** `server/models/ai_image.onnx` | 0.988 | 5e-6 | ~93 ms/ảnh | 345 MB |
| INT8 `server/models/ai_image.int8.onnx` | 0.970 | tới 0.88 | ~42 ms/ảnh | 87 MB |

**Đề xuất dùng FP32.** Lượng tử hoá INT8 làm sai đáng kể một số ảnh; FP32 vẫn nằm trong ngân sách ≤ 5 giây cho ảnh
(G2). Ngưỡng và thông tin kiểm tra nằm trong `server/models/ai_image_meta.json`.

### 5.6. Ảnh chụp AI đời mới vs ảnh thật cùng chủ đề

106 ảnh thật để train, **102 ảnh thật để test**; ảnh AI đánh giá chéo công cụ. Ngưỡng: FPR ≤ 2% trên GenImage val
(nên báo nhầm trên ảnh thật cao hơn 5%; mục này để so sánh cấu hình, không phải số liệu triển khai).

| Cấu hình → công cụ được test | AUC | Bắt được | **Báo nhầm ảnh thật** | Precision | F1 |
|---|---|---|---|---|---|
| A. Chỉ GenImage → ChatGPT | 0.710 | 51% | **21%** | 0.60 | 0.55 |
| A. Chỉ GenImage → Gemini | 0.731 | 47% | **21%** | 0.57 | 0.51 |
| B. + ảnh AI công cụ kia → ChatGPT | 0.836 | 92% | **53%** | 0.51 | 0.66 |
| B. + ảnh AI công cụ kia → Gemini | 0.855 | 95% | **59%** | 0.49 | 0.64 |
| **C. + ảnh AI công cụ kia + nửa ảnh thật → ChatGPT** | 0.722 | 38% | **14%** | 0.62 | 0.47 |
| **C. + ảnh AI công cụ kia + nửa ảnh thật → Gemini** | **0.857** | 65% | **11%** | **0.78** | **0.71** |

Bắt được ảnh AI theo nhóm (cấu hình C, ChatGPT · Gemini):

| borrow | daily | invest | job | prize | romance | shop |
|---|---|---|---|---|---|---|
| 2/10 · 8/10 | 6/15 · 7/15 | 3/7 · 4/7 | 1/8 · 5/8 | 2/6 · 5/5 | 5/7 · 4/7 | 4/8 · 6/8 |

Báo nhầm ảnh thật theo nhóm (cấu hình C, ChatGPT · Gemini):

| borrow | daily | invest | job | phone | prize | romance | shop |
|---|---|---|---|---|---|---|---|
| 3/16 · 4/16 | 5/30 · 2/30 | 0/6 · 0/6 | 1/9 · 0/9 | 2/18 · 3/18 | 0/3 · 0/3 | 2/6 · 0/6 | 1/14 · 2/14 |

**Nhận xét:**

1. **B (92–95%) là kết quả ảo.** Chỉ thêm ảnh AI thì model học "ảnh hiện đại, đẹp = AI" và báo nhầm **53–59%** ảnh
   thật; riêng ảnh tự chụp bị báo nhầm 14–16/18. F1 của B (0.64–0.66) **cao hơn** C với ChatGPT, nên không được
   đánh giá chỉ bằng F1; precision của B dưới 0.5, tức quá nửa số lần cảnh báo là sai.
2. **Model chỉ học GenImage báo nhầm ~21% ảnh thật**, so với 2.3% trên GenImage.
3. **C là cách đúng:** báo nhầm giảm còn 11–14%, precision 0.62–0.78. Điểm yếu là ChatGPT: chỉ bắt được 38%, nhất là
   ảnh `borrow` và `job` của đợt prompt mới.
4. Ảnh **bệnh viện / tai nạn** (`borrow`) và ảnh **tự chụp** vẫn là nơi còn báo nhầm.

### 5.7. Vì sao số liệu thay đổi khi thêm dữ liệu

Lần train đầu (141 ảnh thật, 71 ảnh AI) cho ngưỡng 0.711 và bắt được 50% / 57% (ChatGPT / Gemini). Lần thứ hai
(208 ảnh thật, 121 ảnh AI) cho ngưỡng 0.941 và chỉ bắt được 34% / 38%. Đã phân tích bằng đặc trưng đã lưu để tìm
nguyên nhân:

**Ảnh thật lấy từ Flickr không phải nguyên nhân.** Điểm "AI" (out-of-fold) theo nguồn ảnh thật:

| Nguồn | Số ảnh | Điểm trung vị | Bị báo nhầm ở ngưỡng 0.941 |
|---|---|---|---|
| Google | 104 | 0.057 | 7 (6.7%) |
| Điện thoại | 37 | 0.067 | 0 |
| Flickr (Openverse) | 67 | 0.062 | 3 (4.5%) |

**Nguyên nhân 1: ảnh AI đợt 2 khó hơn.** Điểm trung vị của ảnh AI giảm từ 0.89 → 0.65 (ChatGPT) và 0.92 → 0.79
(Gemini). Các prompt đợt 2 là cảnh đời thường giống ảnh thật (mèo, đóng gói hàng, tổng đài).

**Nguyên nhân 2: số liệu ở ngưỡng 5% rất nhạy với cách chia fold.** Ngưỡng do ~10 ảnh thật khó nhất quyết định, mà
điểm của chúng đều ≥ 0.94, sát trần. Chạy lại **đúng dữ liệu đợt 1** với cách chia fold khác: ngưỡng 0.819 (thay vì
0.711), ChatGPT chỉ bắt được 39% (thay vì 50%).

| Cùng dữ liệu đợt 2, model chỉ ảnh chụp | Recall ChatGPT / Gemini | F1 |
|---|---|---|
| 1 cách chia fold cố định (theo thứ tự tên file) | 34% / 38% | 0.46 / 0.50 |
| Trung bình 3 cách chia ngẫu nhiên | 46% ± 5 / 54% ± 8 | 0.56 / 0.63 |

→ Từ đây mọi số liệu triển khai đều tính trên **nhiều lần chia fold ngẫu nhiên**, và ngưỡng chọn trên điểm gộp của
các lần chia (lệnh `banner`).

Các ảnh thật bị chấm giống AI nhất là ảnh điện thoại xử lý HDR, ảnh studio phông xanh, ảnh chụp đêm, ảnh stock nền
trắng; không thấy ảnh nào lộ rõ là ảnh AI bị gán nhầm.

### 5.8. Thử trọng số mẫu

Thử 9 cách đánh trọng số cho ảnh tự thu thập (GenImage = 1), mỗi cách 5-fold × 3 lần chia ngẫu nhiên, chỉ ảnh chụp:

| Trọng số (ảnh thật / ảnh AI) | AUC ChatGPT | AUC Gemini | Recall ChatGPT | Recall Gemini | F1 ChatGPT | F1 Gemini |
|---|---|---|---|---|---|---|
| **3 / 3 (đang dùng)** | 0.863 | 0.909 | 46% ± 5 | 54% ± 8 | 0.56 | 0.63 |
| 1 / 1 | 0.843 | 0.900 | 45% ± 4 | 58% ± 6 | 0.56 | 0.67 |
| 10 / 10 | 0.816 | 0.832 | 28% ± 8 | 33% ± 6 | 0.38 | 0.44 |
| 30 / 30 | 0.804 | 0.813 | 34% ± 4 | 33% ± 3 | 0.46 | 0.44 |
| 10 / 3 | 0.843 | 0.867 | 34% ± 4 | 44% ± 3 | 0.45 | 0.55 |
| 3 / 10 | 0.876 | 0.909 | 45% ± 3 | 54% ± 1 | 0.56 | 0.64 |
| Cân bằng theo nhóm (3) | 0.862 | 0.908 | 45% ± 3 | 58% ± 3 | 0.56 | 0.66 |
| Ảnh AI đợt 2 ×2 (6) | 0.868 | 0.908 | 49% ± 2 | 56% ± 3 | 0.59 | 0.65 |
| 10 / 10 + cân bằng nhóm | 0.839 | 0.854 | 37% ± 10 | 43% ± 9 | 0.48 | 0.53 |

- Trọng số cao (10, 30) **làm hại**: model học thuộc vài trăm ảnh, quên kiến thức chung từ GenImage.
- Tăng trọng số ảnh thật làm model dè dặt, bỏ sót nhiều ảnh AI hơn.
- Tăng trọng số phía ảnh AI giúp rất ít (+0.01–0.03 F1), gần bằng độ dao động. **Giữ ×3** cho đơn giản.

### 5.9. Banner quảng cáo

**1. Model ảnh chụp (chưa học banner) gần như không dùng được cho banner** (ngưỡng triển khai lúc đó 0.941):

| Công cụ | AUC | Bắt được | Báo nhầm banner thật | Precision | F1 |
|---|---|---|---|---|---|
| ChatGPT | 0.670 | 10% | 5% | 0.30 | 0.15 |
| Gemini | 0.644 | 3% | 5% | 0.12 | 0.05 |

**2. Chéo công cụ:** train thêm banner của công cụ kia + nửa banner thật, test trên công cụ còn lại + nửa banner thật
còn lại. Ngưỡng chọn trên chính nửa test (lạc quan), nên đọc AUC trước:

| Công cụ được test | AUC | Bắt được | Báo nhầm | Precision | F1 |
|---|---|---|---|---|---|
| ChatGPT | 0.931 | 69% | 4% | 0.87 | 0.77 |
| Gemini | 0.914 | 55% | 4% | 0.84 | 0.67 |

→ Học banner của một công cụ giúp bắt được banner của công cụ kia (AUC > 0.9).

**Cảnh báo:** banner AI chỉ có 29 ảnh/công cụ, sinh từ cùng một bộ prompt và đa số cùng phong cách (chữ vàng 3D bóng,
nền rực rỡ); banner thật lọc đến 2021 nên phong cách cũ hơn. Model có thể đang học một phần "phong cách mới = AI".
AUC 0.93–0.96 vì vậy **có thể lạc quan**; banner thật thiết kế năm 2024–2025 có thể bị báo nhầm nhiều hơn.

### 5.10. Model cuối và ngưỡng

Model cuối train trên GenImage + 61 ảnh ChatGPT + 60 ảnh Gemini + 208 ảnh thật + 29 + 29 banner AI + 141 banner thật.

**Chọn ngưỡng:** chia ảnh tự thu thập thành 5 phần, mỗi lần train trên 4 phần rồi chấm phần còn lại; làm lại với
3 cách chia ngẫu nhiên. Gộp điểm out-of-fold của cả 3 lần rồi lấy mức thấp nhất để ≤ 5% ảnh thật **và** ≤ 5% banner
thật bị báo nhầm.

| Ngưỡng | Giá trị |
|---|---|
| FPR ≤ 2% trên GenImage val | 0.833 |
| FPR ≤ 5% trên ảnh thật | 0.891 |
| FPR ≤ 5% trên banner thật | 0.667 |
| **Ngưỡng dùng (lấy giá trị chặt nhất)** | **0.891** |

Ước lượng ở ngưỡng 0.891 (trung bình ± độ lệch qua 3 lần chia):

| Tập | AUC | Bắt được | Báo nhầm (tập thật tương ứng) | Precision | F1 |
|---|---|---|---|---|---|
| Ảnh ChatGPT | 0.853 ± 0.007 | 49% ± 3 | 5% | 0.74 | 0.59 ± 0.02 |
| Ảnh Gemini | 0.908 ± 0.005 | 64% ± 1 | 5% | 0.79 | 0.71 ± 0.00 |
| Banner ChatGPT | 0.954 ± 0.006 | 54% ± 3 | 1% | 0.90 | 0.68 ± 0.03 |
| Banner Gemini | 0.962 ± 0.004 | 48% ± 6 | 1% | 0.89 | 0.63 ± 0.06 |

**Thêm banner có làm hại ảnh chụp không?** Cùng các fold, model không có banner (ngưỡng 0.900): ảnh ChatGPT AUC 0.863,
bắt được 46%, F1 0.56; ảnh Gemini AUC 0.909, bắt được 52%, F1 0.62. → Thêm banner **không làm giảm** kết quả ảnh
chụp (F1 còn tăng nhẹ).

GenImage test ở ngưỡng 0.891: AUC 0.984, bắt được 81%, báo nhầm 0.8%.

**Lưu ý về precision:** precision ở trên tính với tỉ lệ ~1 ảnh AI : 2–4 ảnh thật. Trong chat thực tế, ảnh thật chiếm
đa số áp đảo, nên precision thực tế sẽ **thấp hơn nhiều** (ví dụ 5% ảnh là AI → precision ~0.35).

**Có thể làm tiếp:** ngưỡng 0.891 do ảnh chụp quyết định; riêng banner có thể dùng ngưỡng 0.667 (bắt được nhiều hơn,
vẫn ≤ 5% báo nhầm) nếu thêm bước phân loại "banner hay ảnh chụp" trước. Chưa làm.

## 6. Kiểm soát chất lượng dữ liệu và hạn chế

| Vấn đề | Trạng thái |
|---|---|
| Ảnh trùng giữa nửa train và nửa test | ✅ Đã kiểm tra bằng dHash; đã sửa 4 ảnh Gemini lưu trùng. Có 3 ảnh chụp slide cùng một màn hình nằm ở cả hai nửa (khác nội dung, cùng bối cảnh): rò rỉ nhẹ |
| Ảnh lưu nằm nghiêng theo EXIF | ✅ Đã xoay theo EXIF |
| Watermark (Gemini, ảnh stock, ảnh báo) và nhãn chữ trên banner AI | ✅ Đã cắt hoặc loại |
| Ngưỡng chỉ chọn trên GenImage | ✅ Đã chọn thêm trên ảnh thật và banner thật, out-of-fold |
| Số liệu phụ thuộc cách chia fold | ✅ Lặp 3 lần chia ngẫu nhiên, báo cáo trung bình ± độ lệch |
| Thiên lệch GenImage (ảnh thật ImageNet ~500 px vs ảnh AI vuông) | ⚠️ Chưa xử lý; `chat_degrade` chỉ xoá được khác biệt định dạng. Xem *Fake or JPEG?* (Grommelt et al., 2024) |
| Ảnh Google có thể là ảnh AI hoặc đã chỉnh sửa nhiều | ⚠️ Chỉ giảm rủi ro bằng lọc thời gian và duyệt tay |
| Banner AI ít (58 ảnh), cùng bộ prompt, khác thời kỳ với banner thật | ⚠️ Có thể học phong cách thay vì dấu vết AI (mục 5.9) |
| Chỉ 2 công cụ AI (ChatGPT, Gemini) | ⚠️ Chưa đo được với Grok, Ideogram, Copilot, Meta AI… |
| Ảnh tự chụp có thể đã qua Zalo/Messenger (nhiều ảnh 1299×974) | ⚠️ Chưa có ảnh gốc từ máy ảnh điện thoại |
| Chưa thử ảnh đi qua extension thật | ⚠️ Mới mô phỏng bằng `chat_degrade` |

Ngoài ra: **ảnh AI không có nghĩa là lừa đảo**. Khi tích hợp, chỉ nên coi đây là tín hiệu phụ, cộng điểm khi đi kèm
dấu hiệu lừa đảo khác. Kết quả là **xác suất**, không phải bằng chứng.

## 7. Tái lập

```bash
python -m venv training/.venv
training/.venv/Scripts/pip install torch torchvision --index-url https://download.pytorch.org/whl/cu128
training/.venv/Scripts/pip install "transformers>=4.41" "scikit-learn==1.5.*" pillow numpy huggingface_hub pyarrow onnx onnxruntime

# 1. GenImage (~450 MB/shard)
training/.venv/Scripts/python training/scripts/prepare_ai_images.py --shards \
  data/validation-00000-of-00004.parquet data/validation-00001-of-00004.parquet

# 2. CLIP (khi Hugging Face bị chặn; nếu không, script train tự tải openai/clip-vit-base-patch16)
curl -o training/data/raw/clip_openai/ViT-B-16.pt \
  https://openaipublic.azureedge.net/clip/models/5806e77cd80f8b59890b7e101eabd078d9fb84e6937f9e85e4ecb61988df416f/ViT-B-16.pt
training/.venv/Scripts/python training/scripts/convert_openai_clip.py training/data/raw/clip_openai/ViT-B-16.pt

# 3. Ảnh tự thu thập: training/data/{gpt,gemini,real}/ và training/data/banner/{gpt,gemini,real}/,
#    tên <nhóm>_<số>[_<mô tả>].<đuôi>; ảnh có nhãn chữ cần cắt → <thư mục>/_crop.tsv (file<TAB>tỉ lệ cắt phía trên)
training/.venv/Scripts/python training/scripts/audit_ai_images.py --max-dist 8   # kiểm tra ảnh trùng

# 4. Trích feature → train GenImage → thí nghiệm ảnh chụp → banner + model cuối → xuất ONNX
#    (đổi dữ liệu hoặc tiền xử lý thì xoá file tương ứng trong training/outputs/ai_image/feats/ trước)
training/.venv/Scripts/python training/scripts/train_ai_image.py extract
training/.venv/Scripts/python training/scripts/train_ai_image.py train
training/.venv/Scripts/python training/scripts/train_ai_image.py modern    # thí nghiệm A/B/C, head.json chỉ ảnh chụp
training/.venv/Scripts/python training/scripts/train_ai_image.py banner    # banner + model cuối → head_combined.json
cp training/outputs/ai_image/head_combined.json training/outputs/ai_image/head.json
training/.venv/Scripts/python training/scripts/train_ai_image.py export
```

Kết quả: `training/outputs/ai_image/` (`report.md`, `report_modern.md`, `report_banner.md`, `head*.json`,
`audit_duplicates.json`); model: `server/models/ai_image*.onnx` + `ai_image_meta.json`. Bản đã xuất cũng có trên
Hugging Face: `morex3/scamshield-vi-model`, thư mục `ai_image/`.

| File | Vai trò |
|---|---|
| `training/scripts/ai_image_common.py` | `load_rgb`, `chat_degrade`, `clip_preprocess`, đường dẫn |
| `training/scripts/prepare_ai_images.py` | Tải shard GenImage, kiểm tra file, tạo manifest |
| `training/scripts/convert_openai_clip.py` | Chuyển checkpoint OpenAI → transformers |
| `training/scripts/audit_ai_images.py` | Tìm ảnh trùng (dHash) |
| `training/scripts/train_ai_image.py` | `extract` / `train` / `modern` / `banner` / `export` / `all` |

## 8. Bước tiếp theo

1. **Tích hợp server:** `server/app/services/ai_image.py` (dùng lại `load_rgb` + `clip_preprocess`), thêm trường
   `ai_generated_probability` vào `image_analysis` và mã lý do `IMAGE_AI_GENERATED`, **cập nhật `document.md` mục 7
   cùng PR**. Chỉ cộng điểm khi có dấu hiệu lừa đảo khác.
2. **Banner:** thêm banner AI từ công cụ khác (Ideogram, Grok, Copilot, Canva) và banner thật thiết kế gần đây để
   kiểm tra mẹo "phong cách mới = AI"; thử ngưỡng riêng cho banner. Kết hợp tín hiệu chữ từ OCR (chữ sai, sai dấu
   tiếng Việt) vốn là dấu vết rõ nhất của banner AI.
3. **Thêm ảnh thật:** ảnh gốc từ điện thoại (chép qua cáp / Google Photos chất lượng gốc), ảnh bệnh viện/tai nạn,
   ảnh chụp màn hình.
4. **Thử ảnh đi qua extension thật**: gửi ảnh qua Zalo/Messenger rồi lấy đúng ảnh server nhận để test.
5. Nếu còn thời gian: thử đặc trưng lớp giữa của CLIP hoặc ViT-L/14, chỉ giữ nếu kết quả out-of-fold tăng.

## Tài liệu tham khảo

- Radford et al., 2021 — CLIP. · Ojha et al., 2023 — UnivFD.
- Zhu et al., 2023 — GenImage: A Million-Scale Benchmark for Detecting AI-Generated Image.
- Grommelt et al., 2024 — Fake or JPEG? Revealing Common Biases in Generated Image Detection Datasets.
