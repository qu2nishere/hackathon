# Báo cáo: Phát hiện ảnh do AI tạo bằng CLIP + Linear Probe

> **Phạm vi:** thử nghiệm offline (chưa tích hợp vào server). Kiến thức nền: [clip_linear_probe_summary.md](clip_linear_probe_summary.md).
> **Ngày chạy:** 2026-12-12 · **Phần cứng:** laptop RTX 3050 4 GB, chạy hoàn toàn cục bộ.

## 1. Tóm tắt

| Đánh giá | AUC | Bắt được ảnh AI | Báo nhầm ảnh thật | Precision | F1 |
|---|---|---|---|---|---|
| GenImage (generator đời cũ, ảnh nén kiểu chat) | 0.994 | 94% | 2.3% | 0.98 | 0.96 |
| GenImage, generator **chưa từng thấy** | 0.975 – 0.998 | 69 – 97% | 1.5 – 2.7% | – | – |
| ChatGPT/Gemini vs ảnh thật VN, model **chỉ học GenImage** | 0.72 – 0.73 | 47 – 49% | **19%** | 0.57 | 0.52 |
| ChatGPT/Gemini vs ảnh thật VN, **học thêm công cụ kia + ảnh thật VN** | 0.85 – 0.90 | 44 – 69% | 3 – 10% | 0.77 – 0.89 | 0.59 – 0.73 |
| **Model cuối**, ước lượng 5-fold, ngưỡng 0.711 | – | **50 – 57%** | **5%** | 0.72 – 0.74 | 0.59 – 0.65 |

Kết luận:

1. Đóng băng CLIP ViT-B/16, chỉ train một lớp logistic regression là đủ tốt trên GenImage, kể cả với generator lạ.
   Train trên ảnh **đã bị nén như khi đi qua Zalo/Messenger + extension** là yếu tố quan trọng nhất.
2. Con số đẹp trên GenImage **không chuyển sang ảnh thực tế**: với ảnh ChatGPT/Gemini và ảnh thật Việt Nam cùng chủ
   đề, model chỉ học GenImage bắt được ~48% và báo nhầm ~19%.
3. Muốn cải thiện phải thêm **cả** ảnh AI đời mới **lẫn** ảnh thật cùng chủ đề. Chỉ thêm ảnh AI làm model học mẹo
   "ảnh đẹp, hiện đại = AI" và báo nhầm 49–58% ảnh thật (mục 5.6).
4. Model cuối, ở ngưỡng giữ báo nhầm ảnh thật VN ở 5%, bắt được khoảng **một nửa** ảnh AI. Đủ dùng làm **tín hiệu
   phụ** cộng điểm rủi ro, **chưa đủ** để cảnh báo người dùng một mình.

## 2. Vì sao chọn cách này

- **Không fine-tune CLIP.** Linear probe giữ nguyên CLIP, chỉ học ~500 tham số. Theo UnivFD (Ojha et al., 2023), cách
  này tổng quát hoá sang generator mới tốt hơn so với train/fine-tune mạng CNN.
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

### 3.2. Dữ liệu tự thu thập (ảnh AI đời mới + ảnh thật Việt Nam)

| Tập | Số ảnh dùng | Cách thu thập |
|---|---|---|
| `gpt/` | 36 | ChatGPT (app), 27 prompt theo chiêu lừa đảo + 9 prompt đời thường, tải file gốc (PNG ~1500×1000) |
| `gemini/` | 35 | Gemini (app), cùng prompt (thiếu 1 ảnh `prize`), tải file gốc (WebP ~1752×2336) |
| `real/` | 141 | 104 ảnh Google Ảnh, cùng chủ đề với prompt, từ khoá kèm `before:2022` để tránh ảnh AI; 37 ảnh tự chụp bằng điện thoại (cảnh vật, giấy tờ, màn hình) |

Phân bố theo nhóm (nhóm = chiêu lừa mà ảnh có thể bị lợi dụng):

| Nhóm | Ý nghĩa | Ảnh thật | ChatGPT | Gemini |
|---|---|---|---|---|
| `daily` | đời thường | 34 | 9 | 9 |
| `phone` | ảnh tự chụp điện thoại | 37 | – | – |
| `romance` | lừa tình (bác sĩ, kỹ sư, du thuyền…) | 13 | 5 | 5 |
| `invest` | đầu tư (tiền mặt, siêu xe, vàng…) | 13 | 5 | 5 |
| `borrow` | vay tiền (bệnh viện, tai nạn, lũ lụt…) | 14 | 5 | 5 |
| `job` | tuyển dụng | 12 | 4 | 4 |
| `shop` | mua bán online | 12 | 4 | 4 |
| `prize` | trúng thưởng | 6 | 4 | 3 |
| **Tổng** | | **141** | **36** | **35** |

Ảnh nằm trong `training/data/{gpt,gemini,real}/` (gitignore, không commit). Mỗi thư mục có `_rename_map.tsv` ghi
tên gốc → tên mới và lý do loại.

## 4. Quy trình

### 4.1. Sơ đồ

```
Tiny-GenImage (parquet) ─► prepare_ai_images.py ─► ảnh + manifest.jsonl ─┐
Ảnh tự thu thập ─► duyệt tay, đặt tên, lọc ─► audit_ai_images.py ────────┤
                                                                          ▼
ảnh ─► load_rgb (xoay EXIF, RGB) ─► [cắt watermark Gemini] ─► chat_degrade ─► clip_preprocess ─► CLIP ViT-B/16 (đóng băng)
                                                                                                        │
                                       vector 512 chiều, chuẩn hoá L2 ◄─────────────────────────────────┘
                                                     │
                       StandardScaler + LogisticRegression (chọn C theo AUC val)
                                                     │
              ngưỡng = max(FPR ≤ 2% trên GenImage val, FPR ≤ 5% trên ảnh thật VN, 5-fold) ─► xuất ONNX
```

CLIP lấy từ checkpoint gốc của OpenAI (`openaipublic.azureedge.net`) vì Hugging Face chặn IP (HTTP 429); đã kiểm tra
SHA-256 khớp, chuyển sang `transformers` bằng `convert_openai_clip.py`, cosine similarity với model gốc = 0.999999.

### 4.2. Làm sạch dữ liệu

| Bước | Áp dụng cho | Chi tiết | Kết quả |
|---|---|---|---|
| Kiểm tra file | GenImage | Chỉ nhận JPEG/PNG/WebP, cạnh ngắn ≥ 64 px, `Image.verify()` không lỗi | Loại 1 ảnh |
| Duyệt tay | Ảnh tự thu thập | Ghép tờ ảnh thu nhỏ có đánh số, xem từng ảnh, xếp nhóm theo nội dung | 236 ảnh (71 AI + 165 thật) |
| Đặt tên | Ảnh tự thu thập | `<nhóm>_<số>_<mô tả>.<đuôi>`; nhóm đọc từ tên file | – |
| Lọc kích thước | Ảnh thật | Loại ảnh có cạnh dài < 400 px (ảnh thu nhỏ, mất chi tiết) | Loại 18 ảnh |
| Lọc nguồn không rõ | Ảnh thật | Loại tranh vẽ kỹ thuật số không biết do người hay AI vẽ | Loại 1 ảnh |
| Watermark ảnh AI | Gemini | Cắt 12% phía dưới để bỏ logo ngôi sao (~150 px từ góc phải dưới) | 35 ảnh |
| Watermark ảnh thật | Ảnh Google | Watermark phủ khắp ảnh, hoặc ảnh là đồ hoạ/ảnh chụp màn hình → loại; watermark ở mép/góc → cắt bỏ, giữ bản gốc trong `_excluded/watermark_originals/` | Loại 5, cắt 6 |
| Ảnh trùng | Cả 3 tập | dHash 64-bit, so mọi cặp, khoảng cách ≤ 14 bit; xem tay các cặp nghi ngờ (`audit_ai_images.py`) | 2 cặp nghi ngờ, **không cặp nào trùng thật** |

**Vì sao phải xử lý watermark:** nếu chỉ ảnh AI (hoặc chỉ ảnh thật) có watermark, model sẽ học nhận logo thay vì dấu
vết AI. Đây là một dạng "đường tắt" giống thiên lệch JPEG/PNG của GenImage.

**Kiểm tra lại hàm dHash:** cùng một ảnh trước và sau khi nén/co → khoảng cách 0–1 bit; cắt 5% mép → 10–11 bit; hai
ảnh khác nhau → 28–39 bit. Vì vậy dùng ngưỡng 14 để bắt cả ảnh bị đăng lại có cắt mép.

### 4.3. Tiền xử lý ảnh (dùng chung cho train và server)

| Bước | Hàm | Tham số | Lý do |
|---|---|---|---|
| 1. Mở ảnh | `load_rgb` | `ImageOps.exif_transpose`, đổi sang RGB | Trình duyệt tự xoay ảnh theo EXIF trước khi extension vẽ lên canvas; train phải thấy ảnh đúng chiều như vậy. Bỏ kênh alpha, ảnh xám, CMYK |
| 2. Cắt watermark | `open_row` | Gemini: giữ 88% phía trên | Xem 4.2 |
| 3. Mô phỏng ảnh chat | `chat_degrade` | 70% xác suất nén JPEG q70–95 (nền tảng nén) → co cạnh dài về 1280/1280/1024/720/512 (chọn ngẫu nhiên) → nén JPEG q80/80/65/50 (extension) | Server chỉ nhận ảnh đã qua quy trình này. Áp dụng **cho cả hai lớp** để model không học mẹo "PNG = AI, JPEG = thật" |
| 4. Chuẩn hoá cho CLIP | `clip_preprocess` | Co cạnh ngắn về 224 (bicubic, làm tròn xuống như `CLIPImageProcessor`) → cắt giữa 224×224 → chia 255 → trừ mean, chia std của CLIP → CHW float32 | Viết bằng Pillow + numpy để server không cần `transformers`. Đối chiếu với `CLIPImageProcessor`: sai khác tối đa 0.03 (1–2 mức xám) |

Mỗi ảnh được nén ngẫu nhiên với seed cố định (`seed × 1.000.003 + chỉ số ảnh`), nên chạy lại cho đúng kết quả cũ.

### 4.4. Train và đánh giá

**Trích feature:** CLIP chạy fp16 trên GPU; vector 512 chiều được chuẩn hoá L2. Mỗi ảnh train GenImage lấy 2 phiên
bản nén ngẫu nhiên, mỗi ảnh tự thu thập lấy 4 phiên bản; ảnh val/test lấy 1 phiên bản cố định.

**Probe:** `StandardScaler` + `LogisticRegression(class_weight="balanced")`, chọn `C` theo AUC trên GenImage val.
Ảnh tự thu thập có trọng số ×3 vì ít hơn GenImage nhiều.

**Cách đánh giá:**

| Thí nghiệm | Train | Test | Câu hỏi trả lời |
|---|---|---|---|
| GenImage test | GenImage train | GenImage test | Model có học được không? |
| Độ bền với nén | GenImage train | GenImage test nén JPEG q95/80/65/50 | Nén có làm hỏng kết quả không? |
| Ablation | Ảnh gốc vs ảnh nén | Cả hai | Có cần mô phỏng ảnh chat không? |
| Leave-one-generator-out | Bỏ 1 generator | Generator bị bỏ | Gặp generator lạ thì sao? |
| A / B / C (mục 5.6) | GenImage, ± ảnh AI công cụ kia, ± nửa ảnh thật VN | Công cụ còn lại + nửa ảnh thật VN còn lại | Với ảnh thực tế thì sao? |
| 5-fold (mục 5.7) | Toàn bộ trừ 1 phần | Phần còn lại | Model cuối dùng ngưỡng nào, đạt bao nhiêu? |

Ảnh thật VN chia nửa **xen kẽ trong từng nhóm** (ảnh thứ 1, 3, 5… → train; 2, 4, 6… → test) để hai nửa có cùng phân
bố chủ đề. Ảnh AI đánh giá **chéo công cụ** (train ChatGPT → test Gemini và ngược lại) vì mỗi công cụ chỉ có ~35 ảnh.

### 4.5. Siêu tham số

| Tham số | Giá trị |
|---|---|
| Backbone | CLIP ViT-B/16 (OpenAI), đóng băng; đầu ra 512 chiều |
| Lưới `C` | 0.01, 0.03, 0.1, 0.3, 1, 3 → chọn 0.03 (GenImage), 0.01 (model cuối) |
| Số phiên bản nén / ảnh | GenImage train 2; ảnh tự thu thập 4; val/test 1 |
| Trọng số ảnh tự thu thập | ×3 |
| Ngưỡng | max(FPR ≤ 2% trên GenImage val, FPR ≤ 5% trên ảnh thật VN, 5-fold out-of-fold) |
| Seed | Cố định (0–3 cho nén ngẫu nhiên, 0 cho torch) |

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

### 5.5. File ONNX

| Bản | AUC (300 ảnh GenImage test) | Lệch so với PyTorch | CPU | Dung lượng |
|---|---|---|---|---|
| **FP32** `server/models/ai_image.onnx` | 0.995 | 6e-6 | ~100 ms/ảnh | 345 MB |
| INT8 `server/models/ai_image.int8.onnx` | 0.986 | tới 0.79 | ~47 ms/ảnh | 87 MB |

**Đề xuất dùng FP32.** Lượng tử hoá INT8 làm sai đáng kể một số ảnh; FP32 vẫn nằm trong ngân sách ≤ 5 giây cho ảnh
(G2). Ngưỡng và thông tin kiểm tra nằm trong `server/models/ai_image_meta.json`.

### 5.6. Ảnh AI đời mới vs ảnh thật Việt Nam cùng chủ đề

72 ảnh thật để train, **69 ảnh thật để test**; ảnh AI đánh giá chéo công cụ. Ngưỡng: FPR ≤ 2% trên GenImage val.

| Cấu hình → công cụ được test | AUC | Bắt được | **Báo nhầm ảnh thật VN** | Precision | F1 |
|---|---|---|---|---|---|
| A. Chỉ GenImage → ChatGPT | 0.719 | 47% | **19%** | 0.57 | 0.52 |
| A. Chỉ GenImage → Gemini | 0.730 | 49% | **19%** | 0.57 | 0.52 |
| B. + ảnh AI công cụ kia → ChatGPT | 0.835 | 89% | **49%** | 0.49 | 0.63 |
| B. + ảnh AI công cụ kia → Gemini | 0.794 | 100% | **58%** | 0.47 | 0.64 |
| **C. + ảnh AI công cụ kia + nửa ảnh thật VN → ChatGPT** | **0.853** | 44% | **2.9%** | **0.89** | 0.59 |
| **C. + ảnh AI công cụ kia + nửa ảnh thật VN → Gemini** | **0.903** | 69% | **10%** | 0.77 | **0.73** |

Bắt được ảnh AI theo nhóm (cấu hình C, ChatGPT · Gemini):

| borrow | daily | invest | job | prize | romance | shop |
|---|---|---|---|---|---|---|
| 1/5 · 4/5 | 2/9 · 6/9 | 3/5 · 2/5 | 1/4 · 2/4 | 3/4 · 3/3 | 4/5 · 3/5 | 2/4 · 4/4 |

Báo nhầm ảnh thật theo nhóm (cấu hình C, ChatGPT · Gemini):

| borrow | daily | invest | job | phone | prize | romance | shop |
|---|---|---|---|---|---|---|---|
| 1/7 · 1/7 | 1/17 · 2/17 | 0/6 · 0/6 | 0/6 · 0/6 | 0/18 · 3/18 | 0/3 · 1/3 | 0/6 · 0/6 | 0/6 · 0/6 |

**Nhận xét:**

1. **B (89–100%) là kết quả ảo.** Chỉ thêm ảnh AI thì model học "ảnh hiện đại, đẹp = AI" và báo nhầm **49–58%** ảnh
   thật; riêng ảnh tự chụp bị báo nhầm 13–14/18. F1 của B (0.63–0.64) **cao hơn** C với ChatGPT, nên không được đánh
   giá chỉ bằng F1; precision của B dưới 0.5, tức quá nửa số lần cảnh báo là sai.
2. **Model chỉ học GenImage báo nhầm 19% ảnh thật VN**, so với 2.3% trên GenImage.
3. **C là cách đúng:** AUC 0.85–0.90, precision 0.77–0.89. Điểm yếu là recall với ChatGPT (44%).
4. So với lần chạy trước khi làm sạch (chưa xoay EXIF, chưa xử lý watermark): báo nhầm ở C giảm từ 7–11% xuống
   3–10%, bắt được gần như không đổi.
5. Ảnh **bệnh viện / tai nạn** và ảnh **tự chụp** vẫn là nơi còn báo nhầm.
6. Mẫu nhỏ (69 ảnh thật test, 35–36 ảnh AI mỗi công cụ): các tỉ lệ có sai số cỡ ±7–8%, F1 cỡ ±0.08.

### 5.7. Model cuối và ngưỡng

Model cuối train trên GenImage + 36 ảnh ChatGPT + 35 ảnh Gemini + 141 ảnh thật VN.

**Chọn ngưỡng bằng 5-fold:** chia ảnh tự thu thập thành 5 phần; mỗi lần train trên 4 phần rồi chấm điểm phần còn lại.
Như vậy mọi ảnh đều được chấm bởi một model chưa thấy nó. Ngưỡng = mức thấp nhất mà ≤ 5% ảnh thật VN bị báo nhầm.

| Ngưỡng | Giá trị |
|---|---|
| FPR ≤ 2% trên GenImage val | 0.646 |
| FPR ≤ 5% trên ảnh thật VN (5-fold) | 0.711 |
| **Ngưỡng dùng (lấy giá trị chặt hơn)** | **0.711** |

Ước lượng 5-fold ở ngưỡng 0.711:

| Công cụ | Bắt được | Báo nhầm ảnh thật VN | Precision | F1 |
|---|---|---|---|---|
| ChatGPT | 18/36 (50%) | 7/141 (5.0%) | 0.72 | 0.59 |
| Gemini | 20/35 (57%) | 7/141 (5.0%) | 0.74 | 0.65 |

GenImage test ở ngưỡng 0.711: AUC 0.988, bắt được 90.5%, báo nhầm 1.9%.

**Lưu ý về precision:** precision ở trên tính với tỉ lệ ~1 ảnh AI : 4 ảnh thật. Trong chat thực tế, ảnh thật chiếm
đa số áp đảo, nên precision thực tế sẽ **thấp hơn** con số này.

## 6. Kiểm soát chất lượng dữ liệu và hạn chế

| Vấn đề | Trạng thái |
|---|---|
| Ảnh trùng giữa nửa train và nửa test | ✅ Đã kiểm tra bằng dHash, không có ảnh trùng. Có 3 ảnh chụp slide cùng một màn hình nằm ở cả hai nửa (khác nội dung, cùng bối cảnh): rò rỉ nhẹ |
| Ảnh lưu nằm nghiêng theo EXIF | ✅ Đã xoay theo EXIF. Chỉ 1/3.499 ảnh GenImage bị ảnh hưởng; ảnh tự chụp đã được xoay sẵn |
| Watermark (Gemini, ảnh stock, ảnh báo) | ✅ Đã cắt hoặc loại |
| Ngưỡng chỉ chọn trên GenImage | ✅ Đã chọn thêm trên ảnh thật VN bằng 5-fold |
| Thiên lệch GenImage (ảnh thật ImageNet ~500 px vs ảnh AI vuông) | ⚠️ Chưa xử lý; `chat_degrade` chỉ xoá được khác biệt định dạng. Xem *Fake or JPEG?* (Grommelt et al., 2024) |
| Ảnh Google có thể là ảnh AI hoặc đã chỉnh sửa nhiều | ⚠️ Chỉ giảm rủi ro bằng `before:2022` và duyệt tay; vài ảnh trông như ảnh quảng cáo |
| Dữ liệu tự thu thập nhỏ (212 ảnh), chỉ 2 công cụ AI | ⚠️ Sai số lớn; model có thể học thuộc đặc điểm ChatGPT/Gemini |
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

# 3. Ảnh tự thu thập: đặt vào training/data/{gpt,gemini,real}/ với tên <nhóm>_<số>_<mô tả>.<đuôi>
training/.venv/Scripts/python training/scripts/audit_ai_images.py --max-dist 14   # kiểm tra ảnh trùng

# 4. Trích feature → train GenImage → thí nghiệm A/B/C + model cuối → xuất ONNX
#    (đổi dữ liệu hoặc tiền xử lý thì xoá training/outputs/ai_image/feats/ trước)
training/.venv/Scripts/python training/scripts/train_ai_image.py extract
training/.venv/Scripts/python training/scripts/train_ai_image.py train
training/.venv/Scripts/python training/scripts/train_ai_image.py modern
training/.venv/Scripts/python training/scripts/train_ai_image.py export
```

Kết quả: `training/outputs/ai_image/` (`report.md`, `report_modern.md`, `head.json`, `head_genimage.json`,
`audit_duplicates.json`); model: `server/models/ai_image*.onnx` + `ai_image_meta.json`.

| File | Vai trò |
|---|---|
| `training/scripts/ai_image_common.py` | `load_rgb`, `chat_degrade`, `clip_preprocess`, đường dẫn |
| `training/scripts/prepare_ai_images.py` | Tải shard GenImage, kiểm tra file, tạo manifest |
| `training/scripts/convert_openai_clip.py` | Chuyển checkpoint OpenAI → transformers |
| `training/scripts/audit_ai_images.py` | Tìm ảnh trùng (dHash) |
| `training/scripts/train_ai_image.py` | `extract` / `train` / `modern` / `export` / `all` |

## 8. Bước tiếp theo

1. **Tích hợp server:** `server/app/services/ai_image.py` (dùng lại `load_rgb` + `clip_preprocess`), thêm trường
   `ai_generated_probability` vào `image_analysis` và mã lý do `IMAGE_AI_GENERATED`, **cập nhật `document.md` mục 7
   cùng PR**. Chỉ cộng điểm khi có dấu hiệu lừa đảo khác.
2. **Thêm ảnh thật:** ảnh gốc từ điện thoại (chép qua cáp / Google Photos chất lượng gốc), ảnh bệnh viện/tai nạn,
   ảnh chụp màn hình. Mục tiêu vài trăm ảnh.
3. **Thêm ảnh AI từ công cụ khác** (Copilot, Meta AI, Grok, Flux…), có thể tự động qua API (Replicate/fal.ai).
4. **Thử ảnh đi qua extension thật**: gửi ảnh qua Zalo/Messenger rồi lấy đúng ảnh server nhận để test.
5. Nếu còn thời gian: thử ViT-L/14 hoặc fine-tune 2 block cuối, chỉ giữ nếu kết quả cấu hình C tăng.

## Tài liệu tham khảo

- Radford et al., 2021 — CLIP. · Ojha et al., 2023 — UnivFD.
- Zhu et al., 2023 — GenImage: A Million-Scale Benchmark for Detecting AI-Generated Image.
- Grommelt et al., 2024 — Fake or JPEG? Revealing Common Biases in Generated Image Detection Datasets.
