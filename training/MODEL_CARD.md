# Model Card — ScamShield Text Classifier (`v5` Ensemble: `visobert-scam-v5` + `tfidf-baseline-v5`)

- **Ngày huấn luyện:** 12/12/2026 · **Người thực hiện:** Nhóm ML (Người A & Người B)
- **HF Hub Repo & Tag:** `morex3/scamshield-vi-model` @ tag `v5` (commit `45e80018`, có `manifest.json`)
- **Base models:** `uitnlp/visobert` (XLM-RoBERTa cho mạng xã hội tiếng Việt, EMNLP 2023) + `TF-IDF (char_wb 2-5 + word 1-2) + LogisticRegression`
- **PREPROCESS_VERSION:** `"2"` (`server/app/services/preprocess.py` — thêm `normalize_text` chống lách NFKC, ký tự vô hình, confusables Cyrillic/Greek) · **Tách từ:** Không
- **Phiên bản thư viện tương thích:** `transformers==4.57.3`, `sentencepiece`, `onnxruntime==1.29.0`, `scikit-learn==1.8.0`

---

## 1. Dữ liệu

| Tập | Tổng | Scam (`1`) | Normal (`0`) | Synthetic | Hard negative |
|---|---:|---:|---:|---:|---:|
| `train_v5.csv` | 3.016 | 916 | 2.100 | 1.095 (36,3% ≤ 40%) | 1.228 |
| `val.csv` | 320 | 49 | 271 | 0 | 203 |
| `test.csv` *(khóa)* | 323 | 49 | 274 | 0 | 206 |

- **Nguồn chính:**
  - `vietnamese_sms_dataset` (CC BY 4.0 — 2.991 SMS tiếng Việt thật, đã lọc trùng & gán lại nhãn `label=1` theo `LABELING_GUIDE.md`; ghi nhận nguồn từ `trannguyenthaituan251209/vietnamese_sms_dataset`).
  - Tin cảnh báo báo chí / ngân hàng / cộng đồng đã ẩn danh (`news`, `community`).
  - Dữ liệu bổ sung cân bằng cho tập train (`source=synthetic`, chỉ nằm trong `train`, `0%` trong `val`/`test`): tin chat ngắn có link bình thường (`train_them_v4.csv`), tin cảnh báo/nhắc tới lừa đảo (`warning_hard_negatives.csv`), tin xin OTP / giả công an / mượn tiền / đơn hàng TMĐT thật (`balanced_patch_v3.csv`).
- **Chống rò rỉ dữ liệu:** Lọc trùng chính xác theo `clean_text`, gom nhóm near-duplicate (`group_id`), đảm bảo `0` dòng trùng giữa `train_v5.csv` với `val.csv`, `test.csv` và 10 mẫu Phụ lục A.

---

## 2. Siêu tham số & cấu trúc Ensemble

- **`visobert-scam-v5`:** `backbone = uitnlp/visobert` · `lr = 1.5e-5` · `batch = 16` (`8 × grad_accum 2`) · `epochs = 3` (best checkpoint ở epoch 2 theo `val F1`, `patience = 2`) · `max_len = 256` (dynamic padding) · `weight_decay = 0.05` · `label_smoothing = 0.1` · `dropout = 0.2` · `fp16 = True` · `class_weight = balanced`.
- **`tfidf-baseline-v5`:** `TfidfVectorizer(char_wb, 2..5, min_df=2)` + `TfidfVectorizer(word, 1..2, min_df=2)` + `LogisticRegression(C=1.0, class_weight="balanced", max_iter=2000)`.
- **Soft-voting Ensemble (`MODEL_BACKEND=ensemble`):**
  $$p_{\text{text}} = 0.50 \times p_{\text{visobert\_v5}} + 0.50 \times p_{\text{baseline\_v5}}$$
- **Xuất ONNX (`visobert_v5_onnx`):**
  - `model_fp32.onnx` (`390,5 MB`): sai số xác suất vs PyTorch **`0.000000`** (`< 0.02`), tốc độ CPU `~47 ms/tin` *(khuyên dùng khi Server đủ RAM)*.
  - `model.onnx` INT8 (`134,5 MB`): `mean_abs_prob_diff = 0.0029`, `max_abs_prob_diff = 0.039` (`> 0.02`), tốc độ CPU `~114 ms/tin`.

---

## 3. Kết quả trên tập `val.csv` (320 tin) và `test.csv` (323 tin)

### Trên `test.csv` (323 tin thật: 49 scam, 274 normal, 206 hard negative)

| Model | F1 | Precision | Recall (±95% CI) | ROC-AUC | FP trên Hard Neg (206) | F1 không dấu | Ghi chú |
|---|---:|---:|---:|---:|---:|---:|---|
| `baseline_v3` (TF-IDF) | **0.9412** | 0.9057 | **0.9796** (±4,0%) | 0.9968 | **2** (0,97%) | 0.8319 | Nhẹ `< 1 MB`, `< 2 ms` |
| `baseline_v5` (TF-IDF) | 0.9320 | 0.8889 | **0.9796** (±4,0%) | 0.9961 | 3 (1,46%) | 0.8545 | Train trên `train_v5` |
| PhoBERT | — | — | — | — | — | — | Không làm (ưu tiên viSoBERT) |
| `visobert_v4` (FP32) | 0.9388 | **0.9388** | 0.9388 (±6,7%) | 0.9964 | **2** (0,97%) | **0.9167** | `chat_co_link` FP: `0/101`, hơi overconfident |
| `visobert_v5` (FP32) | 0.8980 | 0.8980 | 0.8980 (±8,5%) | 0.9943 | 3 (1,46%) | 0.8817 | Calibrated tốt nhờ `label_smoothing=0.1` |
| **`Ensemble v5`** *(chính thức)* | **0.9091** | **0.9000** | **0.9184** (±7,7%) | **0.9971** | **2** (0,97%) | — | **ROC-AUC cao nhất**, kết hợp ngữ nghĩa + từ khóa |

### Trên `val.csv` (320 tin thật: 49 scam, 271 normal, 203 hard negative)

| Model | F1 | Precision | Recall | ROC-AUC | FP trên Hard Neg (203) |
|---|---:|---:|---:|---:|---:|
| `baseline_v5` | 0.9800 | 0.9608 | 1.0000 | 0.9992 | 0 (0,0%) |
| `visobert_v5` | 0.9796 | 0.9796 | 0.9796 | 0.9995 | 0 (0,0%) |
| **`Ensemble v5`** | **0.9897** | **1.0000** | **0.9796** | **0.9997** | **0 (0,0%)** |

> **Lưu ý thống kê:** Tập `test.csv` có `323` tin (`49` tin scam), nên sai số 95% CI cho Recall vào khoảng `±4–8` điểm phần trăm. Trong hệ thống hoàn chỉnh, các ca có link xấu (như `bidv.xyz`, `.click`) hoặc yêu cầu OTP/phí cọc tiếp tục được `url_checker.py` và `rules.py` phía server bổ trợ.

---

## 4. Ngưỡng & fusion đã chọn (`server/app/services/fusion.py`)

- `W_TEXT = 0.85` · `W_IMAGE = 0.70` · `W_URL = 0.85` · `W_RULES = 0.50`
- `T_SUSPICIOUS = 0.40` · `T_DANGEROUS = 0.75`
- Công thức Noisy-OR:
  $$\text{risk\_score} = 1 - (1 - W_{\text{text}} p_{\text{text}})(1 - W_{\text{image}} p_{\text{image}})(1 - W_{\text{url}} p_{\text{url}})(1 - W_{\text{rules}} p_{\text{rules}})$$
- Ghi đè: có cờ `BLACKLISTED` hoặc `SAFE_BROWSING` → `risk_score = max(risk_score, 0.95)`.
- `category` hiển thị cho người dùng lấy theo luật phía server (`rules.py`) hoặc mặc định `phishing_account` khi chỉ có link xấu.

---

## 5. Hạn chế đã biết

- **Quy mô dữ liệu thật còn nhỏ & thiên về SMS:** Phần lớn mẫu `val`/`test` thật là SMS (`> 95%`), tỷ lệ tin chat đa nền tảng (Telegram, Discord, Zalo) thật còn ít.
- **Tin cực ngắn / thiếu ngữ cảnh:** Câu ngắn 3–5 từ như `"c nhờ tí việc với"` dễ rơi gần ngưỡng `0.50` vì thiếu ngữ cảnh hội thoại trước đó.
- **Tin OTP / mật khẩu dịch vụ nước ngoài ít gặp:** Một số mẫu OTP thật từ dịch vụ lạ (vd. Steam, Tiki mật khẩu tạm) có thể bị chấm `0.6–0.75` nếu thiếu mẫu tương tự trong train.
- **Lệch phiên bản thư viện:** Bắt buộc ghim `transformers==4.57.3` (vì `transformers 5.x` cắt sai SentencePiece tiếng Việt của `uitnlp/visobert`) và `scikit-learn==1.8.*` (cho `baseline.joblib`).
- **Tài liệu & ngôn ngữ:** Model tối ưu cho tiếng Việt (có dấu, không dấu, teencode); độ chính xác giảm với tin thuần tiếng Anh hoặc hình ảnh có chữ mờ khi OCR lỗi.

---

## 6. Top mẫu sai & sát biên trên `test.csv` (Ensemble v5 — tổng 9 lỗi / 323 tin)

| Tin (rút gọn, đã ẩn danh) | Nhãn | Dự đoán (`ens` / `v5` / `b5`) | Ghi chú |
|---|---:|---:|---|
| `Steam: Dùng mã ****** để thay đổi thông tin tài khoản của bạn` | 0 | `0.755` (`0.686` / `0.824`) | **FP** — OTP dịch vụ game chưa có trong train |
| `Xin chào, mã xác minh của bạn là: [NUMBER], vui lòng không tiết lộ...` | 0 | `0.722` (`0.841` / `0.604`) | **FP** (HN) — câu OTP tiếng Việt chung chung không có tên brand |
| `Mat khau dang nhap Tiki cua ban la: ******. Vui long cap nhat lai...` | 0 | `0.628` (`0.788` / `0.468`) | **FP** — SMS cấp mật khẩu tạm không dấu |
| `Chuc mung ban duoc trai nghiem Goi ho tro tang doanh thu...` | 0 | `0.598` (`0.595` / `0.600`) | **FP** (HN) — quảng cáo hợp pháp giống văn phong trúng thưởng |
| `c nhờ tí việc với` | 0 | `0.524` (`0.429` / `0.618`) | **FP** — câu quá ngắn (4 từ), thiếu ngữ cảnh |
| `Chung toi da nhieu lan co gang lien lac voi ban! Ban co [MONEY] + 59 vong quay...` | 1 | `0.332` (`0.373` / `0.291`) | **FN** — spam cờ bạc không dấu, cấu trúc giống QC nhà mạng |
| `Ngan Hang VPBANK THONG BAO. Chuc Mung Tai Khoan Cua [NAME] Nhan Duoc 1 Luot "QUAY SO"...` | 1 | `0.357` (`0.090` / `0.624`) | **FN** — giả ngân hàng không dấu; `baseline` bắt được (`0.624`) |
| `Thong bao cuoi! Tai khoan con thuong chua nhan: [MONEY] + 59 luot quay mien phi...` | 1 | `0.417` (`0.291` / `0.542`) | **FN** — cờ bạc không dấu; `baseline` bắt được (`0.542`) |
| `Tech-com kinh gui: [POINT] uu tien cua Quy khach se het han trong thoi gian toi...` | 1 | `0.428` (`0.181` / `0.675`) | **FN** — giả điểm thưởng ngân hàng; `baseline` bắt được (`0.675`) |
| `Tai khoan chinh cua Quy khach khong du de dang ky goi D2. Quy khach vui long nap them...` | 0 | `0.482` (`0.495` / `0.468`) | Sát biên (đúng) — nhắc "nạp thêm tiền" giống scam |
| `(TB) Phòng Cảnh sát giao thông... Công an TP.HCM khuyến cáo...` | 0 | `0.431` (`0.108` / `0.753`) | Sát biên (đúng) — `v5` hiểu ngữ cảnh cảnh báo (`0.108`) kéo `b5` (`0.753`) về an toàn |
| `TANG [MONEY] KHI D,K VA XAC MINH TK THE THA0 TRUNG THU0NG 2TR3, SL0T...` | 1 | `0.670` (`0.407` / `0.934`) | Đúng — lách bằng số `0` thay `O`; `b5` (`0.934`) kéo `v5` lên scam |
