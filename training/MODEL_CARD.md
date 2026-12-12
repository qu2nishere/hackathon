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
