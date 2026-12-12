# Kế hoạch dữ liệu và huấn luyện mô hình (2 người)

Kế hoạch này triển khai các việc ML-01 đến ML-08 trong [document.md](document.md). Số mục trong ngoặc, ví dụ (9.5), trỏ về tài liệu đó. Chỗ nào là đề xuất thêm, chưa có trong tài liệu gốc, được ghi **[Đề xuất]**.

**Giả định:** 7 ngày, mỗi người khoảng 8 giờ/ngày. Tài liệu gốc không ghi thời lượng cuộc thi; nếu ngắn hơn, xem mục 6. Các số giờ và tốc độ là ước lượng, sẽ chỉnh lại sau buổi thu thập thử ở Ngày 1.

## 1. Đích đến

| Ưu tiên | Sản phẩm bàn giao | Tiêu chí đạt |
|---|---|---|
| P0 | Bộ dữ liệu đã gán nhãn | Ít nhất 1.500 scam thật và 1.500 normal, đã ẩn danh |
| P0 | `baseline.joblib` | Có báo cáo F1, server nạp được |
| P1 | Model ONNX INT8 trên Hugging Face Hub | F1, Precision, Recall ≥ 0.85 trên test; file ≤ 200 MB |
| P1 | `MODEL_CARD.md`, `metrics.json`, ngưỡng fusion | Đủ nội dung mục 9.10 |

Thứ tự này cố định: có baseline chạy được trước, rồi mới fine-tune. Nếu fine-tune hỏng, nhóm vẫn có sản phẩm để demo.

## 2. Phân vai

| | Người A: Dữ liệu | Người B: Mô hình |
|---|---|---|
| Chịu trách nhiệm chính | ML-01, ML-02, ML-05 | ML-03, ML-04, ML-06, ML-07 |
| Làm chung | Thu thập, gán nhãn 200 mẫu chung, phân tích lỗi, ML-08 | Như bên trái |
| Quyết định cuối về | Nhãn và chất lượng dữ liệu | Cách chia tập, model, ngưỡng |
| Đầu mối với | Người làm extension (tin mẫu để demo) | Người làm server (`preprocess.py`, file model, fusion) |

Dữ liệu là phần nặng nhất, nên B cũng thu thập trong 4 ngày đầu. Mỗi người review PR của người kia (15.1).

## 3. Lịch 7 ngày

| Ngày | Người A | Người B | Cuối ngày phải có |
|---|---|---|---|
| 1 | Viết `LABELING_GUIDE.md`, template CSV; thu thập scam | Viết `clean.py`, kiểm tra schema tự động; tìm dataset công khai và kiểm tra license | 200 mẫu chung được hai người gán nhãn **độc lập**, đã tính kappa; baseline thử chạy thông |
| 2 | Thu thập scam theo chỉ tiêu mục 4 | Thu thập normal và hard negative | Khoảng 1.000 mẫu; sửa hướng dẫn nếu kappa < 0.8 |
| 3 | Tiếp tục scam, ưu tiên loại còn thiếu | Nửa ngày thu thập; nửa ngày làm `split.py`, EDA | Khoảng 2.000 mẫu |
| 4 | Hoàn tất dữ liệu, kiểm tra ẩn danh | Nửa ngày thu thập; chốt chia tập, train baseline | **Mốc P0:** ≥ 3.000 mẫu, khoá tập test, giao `baseline.joblib` |
| 5 | Sinh và duyệt synthetic từ tập train | Fine-tune viSoBERT, sau đó PhoBERT | Bảng so sánh với baseline trên val |
| 6 | Phân tích lỗi trên val, bổ sung dữ liệu train đúng điểm yếu | Train lại 1 lần, xuất ONNX INT8, đẩy lên Hub | **Mốc P1:** model chạy được trên server |
| 7 | Viết `MODEL_CARD.md`, số liệu cho slide | Chốt ngưỡng trên val, chạy test cuối | Dừng thay đổi model; chạy thử toàn bộ Phụ lục A |

Mỗi ngày họp 15 phút: số mẫu theo loại, việc bị kẹt, việc cần cắt.

**Điểm kiểm tra tốc độ, Ngày 1:** hai người cùng thu thập 2 giờ rồi đo số mẫu đạt chuẩn mỗi giờ. Cần khoảng 60 mẫu/người/giờ để kịp Ngày 4. Nếu thấp hơn nhiều, dùng ngay phương án ở mục 6, không đợi đến Ngày 4.

## 4. Chỉ tiêu thu thập **[Đề xuất]**

Các con số ưu tiên những loại có trong kịch bản demo, không phản ánh tỉ lệ lừa đảo ngoài thực tế.

| Scam | Số mẫu | | Normal | Số mẫu |
|---|---:|---|---|---:|
| `impersonation_bank` | 200 | | Hội thoại đời thường | 700 |
| `impersonation_authority` | 200 | | Nhóm học tập, công việc | 400 |
| `fake_job` | 200 | | Mượn, trả, chuyển tiền giữa người quen (*) | 350 |
| `impersonation_delivery` | 150 | | Thông báo thật của ngân hàng (*) | 300 |
| `investment` | 130 | | Quảng cáo hợp pháp (*) | 250 |
| `phishing_account` | 130 | | Giao hàng, OTP thật từ dịch vụ (*) | 250 |
| `borrow_money` | 120 | | | |
| `prize_scam` | 110 | | | |
| `loan_scam` | 110 | | | |
| `shopping` | 60 | | | |
| `romance` | 50 | | | |
| `other_scam` | 40 | | | |
| **Tổng** | **1.500** | | **Tổng** | **2.250** |

(*) Hard negative, gắn `is_hard_negative=1`. Đây là nhóm giúp giảm báo nhầm.

Mức 2.250 normal đạt tỉ lệ 1:1.5 (9.2). Nếu thiếu thời gian, dừng ở 1.500 normal nhưng giữ đủ các nhóm hard negative.

**Quy tắc khi thu thập**
- Ghi `source` ngay lúc nhập. Không gom rồi điền sau.
- Chỉ lấy tin từ chat cá nhân khi những người trong cuộc đồng ý.
- Thay tên, số điện thoại, số tài khoản bằng giá trị giả trước khi commit. Bản thô để ở nơi lưu trữ riêng tư, không đưa lên GitHub.
- Không đưa tin trong Phụ lục A hoặc bộ golden test của server vào train.

## 5. Nguyên tắc để kết quả đáng tin

1. **Chống rò rỉ dữ liệu.** Thêm cột `group_id` **[Đề xuất]**: các tin cùng một mẫu gốc, kể cả tin thật gần giống nhau, có chung `group_id` và nằm trong cùng một tập. Schema 9.3 chưa có cột này.
2. **Thứ tự bắt buộc:** lọc trùng → gán `group_id` → chia tập → mới sinh synthetic, và chỉ từ mẫu thuộc train. Synthetic ≤ 40% tập train.
3. **Test chỉ gồm tin thật,** không có `synthetic` hay `team_written`. Khoá từ Ngày 4, chỉ chạy cho baseline cuối và model cuối. Mọi lựa chọn model và ngưỡng đều dựa trên val.
4. **Tránh model học nguồn thay vì nội dung.** Nếu mọi scam lấy từ báo và mọi normal lấy từ chat, model có thể chỉ phân biệt văn phong. Cần có normal chứa link, thương hiệu, số tiền; báo cáo thêm F1 theo `source`.
5. **So sánh công bằng.** Các model dùng cùng tập chia, `random_state=42`. Chỉ thay baseline nếu model mới tốt hơn trên val, kể cả ở nhóm hard negative và tin không dấu.
6. **Báo cáo độ bất định.** Với khoảng 225 scam trong test, Recall 0.85 có sai số khoảng ±5 điểm phần trăm (khoảng tin cậy 95%). Ghi khoảng tin cậy bootstrap cạnh F1.

**Để dùng tiếp sau cuộc thi**
- Server và training dùng chung một `preprocess.py`, kèm `preprocess_version.txt`.
- Mỗi lần train lưu phiên bản dữ liệu, commit, cấu hình và `metrics.json`.
- Phiên bản sau lấy dữ liệu từ `feedback/*.jsonl` mà người dùng đồng ý gửi, gán nhãn lại rồi mới train (9.11).

## 6. Khi thiếu thời gian

Cắt theo thứ tự từ trên xuống:

1. Bỏ PhoBERT, chỉ fine-tune viSoBERT (mặc định của Q2).
2. Bỏ đầu phân loại `category`, lấy loại lừa đảo từ luật (Q5).
3. Giảm synthetic.
4. Bỏ fine-tune, dùng baseline.

**Không cắt:** tập test sạch, hard negative, ẩn danh, baseline.

**Nếu cuộc thi chỉ 48 giờ [Đề xuất]:** 24 giờ đầu lấy khoảng 1.000–1.500 mẫu thật và giao baseline; 12 giờ tiếp theo fine-tune viSoBERT một đầu; 12 giờ cuối xuất model, tích hợp, demo. Mức này **không đạt** mốc 3.000 mẫu của M2, cần cả nhóm đồng ý và ghi vào nhật ký thay đổi.

## 7. Cần chốt với cả nhóm trong Ngày 1

1. **Công thức fusion (8.7) chưa cho ra badge đỏ ở cảnh demo Discord.** Với tin chỉ có chữ, dù model chắc chắn 100%, điểm tối đa từ model là 0.65, dưới ngưỡng `dangerous` 0.75. Theo các luật ví dụ ở mục 8.5:

   | Tin Phụ lục A | Điểm luật | Điểm cuối cao nhất | Kết quả | Mong đợi |
   |---|---:|---:|---|---|
   | #1 Tuyển CTV, nạp 200k | 0.25 | 0.69 | suspicious | dangerous |
   | #4 Giả công an | 0 | 0.65 | suspicious | dangerous |
   | #5 Xin mã OTP | 0.35 | 0.71 | suspicious | dangerous |

   Đề xuất: B và người làm server chỉnh trọng số trên val ngay khi có baseline. Ví dụ, tăng trọng số `p_text` từ 0.65 lên 0.85 thì cả ba tin có thể vượt 0.75 nếu model đủ chắc chắn; cần kiểm tra lại tỉ lệ báo nhầm.

2. **Cách xuất ONNX.** Lệnh `optimum-cli` ở mục 9.9 dành cho model phân loại chuẩn một đầu. Nếu làm model hai đầu (9.7), B cần viết phần xuất riêng bằng `torch.onnx.export`. Nên xong bản một đầu trước.

3. **Thứ tự thay token trong `preprocess.py`.** Số điện thoại 10 số cũng khớp mẫu số tài khoản 8–16 số (8.3). Phải thay `<PHONE>` trước `<ACCOUNT>`, và có test cho việc này.

4. **Thêm cột `group_id`** vào schema 9.3.

5. **Thời lượng cuộc thi** và tên người nhận vai A, B.

## 8. Việc làm ngay

- [ ] A: tạo `training/data/LABELING_GUIDE.md` và template CSV
- [ ] B: tạo `clean.py`, chốt giao diện `preprocess.py` với người làm server
- [ ] Cả hai: thu thập thử 2 giờ, đo tốc độ
- [ ] Cả hai: gán nhãn độc lập 200 mẫu, tính kappa
- [ ] Cả hai: chốt 5 điểm ở mục 7 với nhóm, ghi vào mục 18 của `document.md`
