# Người A: tiến độ thu thập dữ liệu

Kế hoạch: [plan.md](plan.md). Cập nhật cuối mỗi lượt, khoảng 1 phút. Không ghi nội dung tin nhắn vào đây.

**Cập nhật lần cuối:** 12/12 11:21 · **Đang làm:** Bước 2 · **Bị kẹt:** không

## Tổng quan

| Bước | Hạn | Trạng thái | Xong lúc |
|---|---|---|---|
| 0. Hướng dẫn gán nhãn, file mẫu, tìm dataset | | ✅ Xong | 12/12 10:13 |
| 1. Sheet và form | 11:00 | ⬜ Chưa | |
| 2. Thu thập 150 scam | 14:35 | 🟡 Đang làm | |
| 3. Gán lại nhãn dataset | 16:45 | 🟡 Có nhãn nháp, chờ người duyệt | |
| 4. Gán chung, kappa | 17:15 | ⬜ Chưa | |
| 5. Bàn giao cho B | 17:40 | ⬜ Chưa | |
| 6. Synthetic | 20:05 | ⬜ Chưa | |
| 7. Phân tích lỗi | 02:30 | ⬜ Chưa | |
| 8. Model card | 03:05 | ⬜ Chưa | |

Ký hiệu: ⬜ Chưa · 🟡 Đang làm · ✅ Xong · ❌ Bỏ (ghi lý do ở nhật ký)

## Bước 1. Chuẩn bị

- [ ] Nhập template, xoá 2 dòng ví dụ, thêm 2 cột hội thoại
- [ ] Cột `text` là văn bản thuần tuý
- [ ] Tạo đủ tab, dropdown, quy tắc tô đỏ
- [ ] Chia sẻ Sheet riêng cho B
- [x] ~~Gửi form cho bạn bè~~ Bỏ, không đủ thời gian
- [ ] Nhập thử 1 tin

## Bước 2. Thu thập

| Lượt | Giờ | Mục tiêu cộng dồn | Tin mới | Cộng dồn |
|---|---|---:|---:|---:|
| 1. Điện thoại của mình | 11:00 | 25 | | |
| 2. Điện thoại người nhà | 11:25 | 50 | | |
| 3. `fake_job` | 12:35 | 75 | | |
| 4. `borrow_money` | 13:05 | 100 | | |
| 5. `impersonation_authority` | 13:35 | 125 | | |
| 6. `phishing_account`, form, bù | 14:05 | 150 | | |

| Loại | Hiện có | Tối thiểu | Đủ |
|---|---:|---:|---:|
| `fake_job` | 36 | 25 | 40 |
| `borrow_money` | 10 | 25 | 40 |
| `impersonation_authority` | 8 | 20 | 35 |
| `phishing_account` | 4 | 20 | 35 |
| Loại khác | 46 | – | – |

Đếm nhanh trong Sheet: `=COUNTIFS(scam_A!D:D,"fake_job",scam_A!K:K,0)`

**Điểm kiểm tra 1 (11:50):** ___ tin → chọn mức: ☐ Đủ ☐ Tối thiểu

## Bước 3. Gán lại nhãn dataset

| Mốc | Mục tiêu đã đọc | Thực tế |
|---|---:|---:|
| 15:15 | 150 | |
| 15:45 | 350 | |
| 16:15 | 560 | |
| 16:45 | Hết | |

Nhãn nháp do AI gán (A mới duyệt 4 dòng): scam 665 · normal 27 · chưa có nhãn 2 · còn cờ cần xem 103 dòng

## Bước 4. Gán chung

Tỉ lệ khớp: ___ · Kappa lần đầu: ___ · Loại hay lệch nhất: ___

## Bước 5. Bàn giao

- [ ] Hết `needs_review=1`, hết dòng đỏ
- [ ] Đã kiểm tra ẩn danh
- [ ] Không trùng Phụ lục A
- [ ] Đã gửi `scam_A.csv` (___ dòng), `dataset_relabel.csv` (___ dòng)
- [ ] B xác nhận

## Bước 6–8

- [ ] Nhận `train.csv` từ B **trước khi** làm synthetic
- [ ] Synthetic: sinh ___ · giữ ___ · chiếm ___% tập train
- [ ] Lỗi trên val: bỏ sót ___ · báo nhầm ___ · nhãn sai đã sửa ___
- [ ] Tin bổ sung cho train: ___ / 100
- [ ] Phần dữ liệu trong model card

## Nhật ký

| Giờ | Việc, quyết định, sự cố |
|---|---|
| 12/12 10:13 | Xong hướng dẫn gán nhãn và file mẫu. Tìm được dataset 2.991 SMS, CC BY 4.0 |
| 12/12 10:35 | Đã mở thử bài báo và trang ngân hàng: hầu như không có tin nguyên văn, nên ưu tiên điện thoại và ảnh chụp |
| 12/12 10:55 | Bỏ form, lấy từ web: 77 tin scam từ 40 trang báo và cảnh báo, một phần chép từ ảnh. Trong đó 22 tin cần xem lại |
| 12/12 10:55 | Dataset còn sót số tài khoản và tên người. Đã che dãy số dài, **tên người vẫn phải kiểm tra tay** trước khi đưa lên git |
| 12/12 10:55 | Thiếu chat đời thường: cần xuất thêm từ Zalo/Messenger của nhóm |
| 12/12 11:05 | Thêm đợt 2 (gõ văn bản thuê, mã mời ngân hàng, "tặng vốn"): tổng 104 tin scam, 36 tin cần xem lại |
| 12/12 11:05 | Kẻ lừa chèn dấu chấm/phẩy giữa chữ để né bộ lọc. Đề nghị B thêm bước gỡ dấu vào `preprocess.py`, sau bước thay URL. Thử nghiệm: đúng 5/5 tin có chèn dấu, sửa nhầm 3/1.855 tin thường |
| Sau 11:05 | Gán nháp 701 tin dataset. Cột `annotator` ghi `AI-nhap`, đổi thành `A` sau khi duyệt |
| Sau 11:05 | 364/661 tin scam của dataset nghi do máy sinh: không đưa vào val/test. 92 tin khác là spam cờ bạc bị làm nhiễu chữ |
| 12/12 11:21 | Lọc 250 tin chat đời thường do AI viết từ bộ Thormia (MIT) ra `synthetic_chat.csv`: **chỉ cho train**, tính vào trần 40% synthetic. Vẫn cần chat thật cho val/test |
| Sau 11:21 | A bỏ 7 tin ký tự vô nghĩa, chốt 4 tin mời gọi nhạy cảm qua Telegram là scam (`romance`). 103 dòng còn cờ: giữ nhãn nháp, train thử rồi xem lại theo lỗi của model |
| Sau 11:35 | Thêm cột `train_only` vào 4 file dữ liệu, `clean.py` và `split.py`: tin nháp và tin nghi máy sinh được học nhưng không vào val/test. Baseline thử: val F1 0,92 (precision 0,86, recall 1,00, chỉ 49 tin scam). Còn báo nhầm chat ngắn đời thường: cần chat thật |
| 12/12 13:29 | Che thêm thông tin cá nhân còn sót. Đã chia dữ liệu bản 1 (train 2.176 / val 320 / test 323), đẩy lên repo Hugging Face riêng tư |
| 12/12 13:29 | `.gitignore` chặn thêm `processed/` và mọi CSV/JSONL trong `training/data/` |
