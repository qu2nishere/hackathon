# Kế hoạch dữ liệu và huấn luyện mô hình: 2 người, 22 giờ

Kế hoạch này triển khai phần ML của [document.md](document.md). Số mục trong ngoặc, ví dụ (9.5), trỏ về tài liệu đó. **T+0** là lúc còn 22 giờ; T+22 là hết giờ.

Số mẫu, giờ và tốc độ là ước lượng, sẽ chỉnh ở điểm kiểm tra T+2.

> ⚠️ **Cập nhật 12/12/2026 (ADR 004):** server giờ là nơi quyết định duy nhất. `preprocess.py` đã tăng lên **`PREPROCESS_VERSION = "2"`**: `clean_text` gọi `normalize_text` trước (NFKC, xoá ký tự vô hình, đổi chữ Cyrillic/Greek trông giống Latin) để chống lách. Nhóm model **import trực tiếp `server/app/services/preprocess.py`**, không viết bản riêng. Model đã train trên bản 1 phải train lại (baseline chỉ mất vài phút). Số mục trong tài liệu gốc đã đổi: tiền xử lý vẫn là **8.3**, tổng hợp điểm nay là **8.8** (trước là 8.7).

## 1. Mục tiêu

| Ưu tiên | Sản phẩm | Hạn | Tiêu chí đạt |
|---|---|---|---|
| P0 | Baseline thử | T+3 | Server nạp được `baseline.joblib`, chưa cần chính xác |
| P0 | Dữ liệu thật | T+7 | 400 scam + 500 normal (tối thiểu 250 + 350), đã ẩn danh |
| P0 | Baseline chính thức | T+8 | Có F1, Precision, Recall trên val |
| P1 | viSoBERT, ONNX INT8 | T+13 | Tốt hơn baseline trên val, chạy được trên server |
| P0 | Khoá model, chạy test | T+18 | Có `metrics.json` và `MODEL_CARD.md` bản ngắn |

**Khác với tài liệu gốc:** mốc 3.000 mẫu (M2) không khả thi trong 22 giờ. Mục tiêu mới là khoảng 900 tin thật cộng tối đa 400 tin synthetic. F1 ≥ 0.85 vẫn là đích, nhưng không chắc đạt; nhóm báo cáo đúng số đo được.

**Không làm:** PhoBERT, đầu phân loại `category`, vòng học lại từ feedback. Loại lừa đảo hiển thị cho người dùng lấy từ luật phía server (Q5).

## 2. Phân vai

- **Người A, dữ liệu:** scam, synthetic, ẩn danh, phân tích lỗi, model card.
- **Người B, mô hình:** tiền xử lý, normal, chia tập, train, xuất ONNX, làm việc với người phụ trách server.

## 3. Lịch theo giờ

| Giờ | Người A | Người B |
|---|---|---|
| 0:00–0:30 | Cả hai: chốt quy tắc gán nhãn 1 trang, cột CSV, mục 7 | Kiểm tra Kaggle bật được GPU và Internet |
| 0:30–2:00 | Thu thập scam | `preprocess.py`, `clean.py`, script train baseline |
| **2:00** | **Điểm kiểm tra tốc độ** | **Điểm kiểm tra tốc độ** |
| 2:00–3:00 | Thu thập scam | Giao baseline thử cho server |
| 3:00–6:00 | Thu thập scam | Thu thập normal và hard negative |
| 6:00–7:00 | Cả hai: gán nhãn độc lập 100 mẫu chung, xử lý bất đồng | Lọc trùng, gán `group_id` |
| 7:00–8:00 | Kiểm tra ẩn danh toàn bộ | Chia tập, **khoá test**, train và giao baseline |
| 8:00–10:00 | Sinh và duyệt synthetic từ tập train | Chỉnh fusion trên val cùng người làm server; chuẩn bị notebook |
| 10:00–13:00 | **Ngủ (10:00–14:00)** | Fine-tune viSoBERT, so với baseline, xuất ONNX |
| **13:00** | | **Quyết định: dùng viSoBERT hay baseline** |
| 13:00–17:00 | Từ 14:00: phân tích lỗi trên val, thêm tối đa 100 mẫu train, viết model card | **Ngủ (13:00–17:00)** |
| 17:00–18:00 | Rà lại Phụ lục A trên server | Train lại tối đa 1 lần; **khoá model**, chạy test |
| 18:00–20:00 | Cả hai: kiểm thử cùng extension, số liệu cho slide | Hỗ trợ sửa lỗi tích hợp |
| 20:00–22:00 | Cả hai: tập demo 3 lần, quay video dự phòng | Không thay model, không thêm tính năng |

**T+2, kiểm tra tốc độ:** A cần có khoảng 100 scam. Nếu dưới 60, chuyển ngay sang mức tối thiểu 250 scam và 350 normal.

**T+13, chọn model:** chỉ dùng viSoBERT khi đủ cả ba điều kiện: F1 trên val cao hơn baseline, không báo nhầm nhiều hơn ở nhóm hard negative, và xác suất ONNX lệch PyTorch dưới 0.02 (9.9). Thiếu một điều kiện thì dùng baseline. Sau T+18 không đổi nữa.

## 4. Chỉ tiêu thu thập

> **Cập nhật:** đã tìm được dataset SMS thật, giấy phép CC BY 4.0. Phần tự thu thập giảm còn khoảng 350 tin; thời gian còn lại dùng để gán lại nhãn dataset. Làm theo [LABELING_GUIDE.md](../training/data/LABELING_GUIDE.md) mục 3. Bảng dưới là mức phủ tối thiểu mỗi loại sau khi gộp hai nguồn.

Ưu tiên các loại có trong kịch bản demo, không phản ánh tỉ lệ thực tế.

| Scam | Số mẫu | | Normal | Số mẫu |
|---|---:|---|---|---:|
| `fake_job` | 70 | | Hội thoại đời thường | 150 |
| `impersonation_bank` | 65 | | Nhóm học tập, công việc | 80 |
| `impersonation_authority` | 60 | | Mượn, trả, chuyển tiền giữa người quen (*) | 80 |
| `phishing_account` | 45 | | Thông báo thật của ngân hàng (*) | 70 |
| `impersonation_delivery` | 40 | | Giao hàng, OTP thật từ dịch vụ (*) | 70 |
| `borrow_money` | 40 | | Quảng cáo hợp pháp (*) | 50 |
| `prize_scam` | 35 | | | |
| `investment` | 25 | | | |
| `loan_scam` | 20 | | | |
| **Tổng** | **400** | | **Tổng** | **500** |

(*) Hard negative, gắn `is_hard_negative=1`. Không cắt nhóm này vì nó giúp giảm báo nhầm.

- Tìm dataset công khai tối đa 30 phút, có kiểm tra license. Không thấy thì bỏ qua.
- Ghi `source` và `category` ngay lúc nhập.
- Chỉ lấy tin từ chat cá nhân khi người trong cuộc đồng ý. Thay tên, số điện thoại, số tài khoản trước khi commit; không đưa bản thô lên GitHub.
- Không đưa tin Phụ lục A vào dữ liệu train.

## 5. Chia tập và quy tắc tin cậy

| Tập | Scam thật | Normal thật | Synthetic |
|---|---:|---:|---:|
| Train | 250 | 350 | Tối đa 400 (40% tập train) |
| Val | 60 | 90 | 0 |
| Test | 90 | 110 | 0 |

1. Làm đúng thứ tự: lọc trùng → gán `group_id` → chia tập → sinh synthetic chỉ từ mẫu train.
2. Các tin gần giống nhau có chung `group_id` và nằm cùng một tập. Cột này là đề xuất thêm so với schema 9.3.
3. Chọn model và ngưỡng trên val. Test chỉ chạy một lần ở T+18, cho baseline và model được chọn.
4. Scam và normal đều cần có link, thương hiệu, số tiền. Nếu không, model chỉ học cách phân biệt nguồn tin.
5. Ghi rõ trên slide: test có khoảng 200 tin. Nếu Recall là 0.85 thì sai số khoảng ±7 điểm phần trăm (khoảng tin cậy 95%).

**Để dùng tiếp sau cuộc thi:** server và training dùng chung `preprocess.py`; mỗi lần train lưu commit, cấu hình và `metrics.json`; model card nêu rõ hạn chế của dữ liệu nhỏ.

## 6. Nếu bị trễ, cắt theo thứ tự

1. Lần train lại ở T+17.
2. Synthetic: giảm còn 150 hoặc bỏ.
3. viSoBERT: bỏ hẳn nếu T+11 chưa train xong lần đầu. Demo bằng baseline và luật.

**Không cắt:** tập test sạch, hard negative, ẩn danh, baseline, giờ ngủ, 2 giờ cuối để tập demo.

## 7. Cần chốt trong 30 phút đầu

1. **Sửa công thức fusion (8.7).** Với tin chỉ có chữ, dù model chắc chắn 100%, badge đỏ vẫn không hiện ở các tin demo dưới đây (ngưỡng `dangerous` là 0.75):

   | Tin Phụ lục A | Điểm luật | Điểm cao nhất | Mong đợi |
   |---|---:|---:|---|
   | #1 Tuyển CTV, nạp 200k | 0.25 | 0.69 | dangerous |
   | #4 Giả công an | 0 | 0.65 | dangerous |
   | #5 Xin mã OTP | 0.35 | 0.71 | dangerous |

   Đề xuất tạm: tăng trọng số `p_text` từ 0.65 lên 0.85, rồi kiểm tra báo nhầm trên val ở T+8.

2. **Thứ tự thay token:** thay `<PHONE>` trước `<ACCOUNT>`, vì số điện thoại 10 số cũng khớp mẫu tài khoản 8–16 số (8.3).
3. **Giao diện với server:** tên file model, hàm tiền xử lý, đầu ra `scam_probability`.
4. **Ghi vào mục 18 của `document.md`:** hạ mốc dữ liệu M2, thêm `group_id`, trọng số fusion mới.
