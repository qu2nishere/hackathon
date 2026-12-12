# Người A: kế hoạch thu thập dữ liệu

**Ngày:** 12/12/2026 · **Theo dõi:** [progress.md](progress.md) · **Quy tắc gán nhãn:** [LABELING_GUIDE.md](../../../training/data/LABELING_GUIDE.md) · **Kế hoạch chung:** [ke-hoach-ml-2-nguoi.md](../../../document/ke-hoach-ml-2-nguoi.md)

Giờ dưới đây tính T+0 ≈ 10:05 ngày 12/12, hết giờ ≈ 08:05 ngày 13/12. Nếu hạn nộp thật khác, dời toàn bộ lịch theo. Tốc độ là ước lượng, chỉnh lại lúc 11:50.

## 1. Mục tiêu

**17:40 hôm nay giao cho B một bảng dữ liệu sạch, gồm:**

| Phần | Ai làm | Số lượng |
|---|---|---:|
| Scam tự thu thập | A | 150 |
| Tin rác/lừa đảo từ dataset, đọc và gán lại nhãn | A | Khoảng 700–800 |
| Chat bình thường, hard negative | B | 200 |
| Tin nhãn 0 từ dataset | B xử lý bằng script | Khoảng 1.855 |

**150 scam tự thu thập chia như sau:**

| Loại | Đủ | Tối thiểu |
|---|---:|---:|
| `fake_job` | 40 | 25 |
| `borrow_money` | 40 | 25 |
| `impersonation_authority` | 35 | 20 |
| `phishing_account` | 35 | 20 |
| **Tổng** | **150** | **90** |

Gặp loại khác vẫn nhập, nhưng không tính vào 150 tin này.

## 2. Lịch trong ngày

| Giờ | Việc | Xong khi |
|---|---|---|
| 10:35–11:00 | **Bước 1:** tạo Sheet, gửi form | Nhập thử được 1 tin, form đã gửi |
| 11:00–11:50 | **Bước 2:** lượt 1 và 2 | 50 tin |
| 11:50–12:05 | **Điểm kiểm tra 1** | Đã chọn mức Đủ hay Tối thiểu |
| 12:05–12:35 | Ăn trưa | |
| 12:35–14:35 | **Bước 2:** lượt 3 đến 6 | Cộng dồn 150 tin |
| 14:35–14:45 | Nghỉ | |
| 14:45–16:45 | **Bước 3:** gán lại nhãn dataset | Mọi dòng có `label` hoặc đã bỏ |
| 16:45–17:15 | **Bước 4:** gán 100 tin chung với B | Kappa ≥ 0.8 |
| 17:15–17:40 | **Bước 5:** kiểm tra và bàn giao | B xác nhận đọc được file |
| 17:40–18:35 | Ăn tối, nghỉ; trả lời B nếu file lỗi | B báo đã chia tập |
| 18:35–20:05 | **Bước 6:** synthetic | 200 tin đã duyệt |
| 20:05–00:05 | **Ngủ** | |
| 00:05–02:30 | **Bước 7:** phân tích lỗi, bù dữ liệu | Tối đa 100 tin mới |
| 02:30–03:05 | **Bước 8:** model card | Đủ phần dữ liệu |
| 03:05–04:05 | Chạy Phụ lục A trên server, ghi tin sai | Có danh sách cho B |
| 04:05–08:05 | Kiểm thử và tập demo cùng nhóm | Theo kế hoạch chung |

## 3. Các bước chi tiết

### Bước 1. Chuẩn bị (10:35–11:00)

**1.1. Tạo Google Sheet `scamshield-data`**
1. Tệp → Nhập → tải lên [template.csv](../../../training/data/template.csv). Xoá 2 dòng ví dụ.
2. Thêm 2 cột cuối: `conversation_id` (cột M), `turn_index` (cột N).
3. Chọn cột B (`text`) → Định dạng → Số → **Văn bản thuần tuý**. Không làm bước này thì tin bắt đầu bằng `+` hoặc `=` sẽ bị hiểu là công thức.
4. Chỉ chia sẻ cho email của B. **Không** bật "bất kỳ ai có đường liên kết".

**1.2. Tạo các tab**

| Tab | Dùng để |
|---|---|
| `scam_A` | Tin A tự thu thập |
| `normal_B` | Tin B tự thu thập |
| `dataset_relabel` | Tin dataset cần đọc lại |
| `chung_A`, `chung_B` | Mỗi người gán riêng 100 tin chung |
| `bo` | Tin bị loại, kèm lý do |

Các tab dữ liệu dùng cùng thứ tự cột với `scam_A`.

**1.3. Tạo dropdown** (Dữ liệu → Xác thực dữ liệu)
- C `label`, H `is_hard_negative`, K `needs_review`: `0`, `1`
- D `category`: `none`, `impersonation_bank`, `impersonation_authority`, `impersonation_delivery`, `fake_job`, `investment`, `prize_scam`, `loan_scam`, `borrow_money`, `phishing_account`, `romance`, `shopping`, `other_scam`
- E `source`: `community`, `news`, `bank_warning`, `public_dataset`, `synthetic`, `team_written`, `feedback`
- F `platform`: `zalo`, `messenger`, `telegram`, `discord`, `sms`, `unknown`
- I `annotator`: `A`, `B`

**1.4. Tô đỏ dòng sai** (Định dạng → Định dạng có điều kiện → Công thức tuỳ chỉnh, vùng `A2:N`)
```
=AND($B2<>"",OR(AND($C2=0,$D2<>"none"),AND($C2=1,$D2="none"),AND($C2=1,$H2=1)))
```
Nếu Sheet báo lỗi công thức, đổi dấu `,` thành `;` (do cài đặt vùng Việt Nam). Áp dụng cho mọi công thức trong file này.

**1.5. Gửi form cho bạn bè.** Gửi sớm vì cần thời gian chờ. Google Form gồm:
1. Dán nội dung tin lừa đảo bạn từng nhận (bắt buộc)
2. Nhận ở đâu? Zalo / Messenger / Telegram / Discord / SMS / Khác
3. ☐ Tôi đồng ý cho dùng tin này, sau khi ẩn danh, để huấn luyện mô hình (bắt buộc)

Tin nhắn mẫu để gửi nhóm lớp, gia đình:
> Mọi người ơi, nhóm mình đang làm hackathon về cảnh báo tin nhắn lừa đảo. Ai từng nhận tin lừa đảo (tuyển CTV, giả công an, mượn tiền, xin mã OTP...) thì dán giúp mình vào form này nha, mất 1 phút. Nhớ xoá tên, số điện thoại giúp mình. Cảm ơn mọi người! [link form]

### Bước 2. Thu thập 150 tin scam (6 lượt × 25 phút, nghỉ 5 phút)

Mỗi lượt đặt mục tiêu 25 tin. Chỉ làm một việc trong mỗi lượt.

| Lượt | Giờ | Nguồn / loại | Làm gì |
|---|---|---|---|
| 1 | 11:00–11:25 | Điện thoại của bạn | Mở SMS → Spam và bị chặn; Messenger → Tin nhắn đang chờ → Spam; Zalo → tin từ người lạ; Telegram → nhóm lạ kéo vào |
| 2 | 11:25–11:50 | Điện thoại người nhà | Xin phép, rồi làm như lượt 1 |
| 3 | 12:35–13:00 | `fake_job` | Ảnh chụp, bài đăng; từ khoá bên dưới |
| 4 | 13:05–13:30 | `borrow_money` | Như trên |
| 5 | 13:35–14:00 | `impersonation_authority` | Như trên |
| 6 | 14:05–14:30 | `phishing_account`; nhập tin từ form | Như trên, rồi bù loại đang thiếu nhất |

**Từ khoá** (Google Hình ảnh và ô tìm kiếm Facebook)

| Loại | Từ khoá |
|---|---|
| `fake_job` | `ảnh chụp tin nhắn lừa đảo cộng tác viên` · `tin nhắn tuyển ctv làm nhiệm vụ telegram` · `bóc phốt lừa đảo ctv shopee` |
| `borrow_money` | `tin nhắn hack facebook mượn tiền` · `bị hack zalo nhắn mượn tiền ảnh chụp` · `cảnh báo nick facebook bị hack vay tiền` |
| `impersonation_authority` | `tin nhắn giả danh công an ảnh chụp` · `tin nhắn giả vneid` · `tin nhắn giả phạt nguội` · `tin nhắn giả mạo điện lực` |
| `phishing_account` | `tin nhắn xin mã otp lừa đảo` · `bình chọn giúp lừa đảo mất facebook` · `tin nhắn tài khoản sắp bị khóa xác minh` |

**Về các bài báo:** đã mở thử bài của Nhân Dân và MSB, gần như chỉ mô tả thủ đoạn, không có tin nguyên văn. Đừng tốn thời gian đọc chữ; chỉ lướt tìm **ảnh chụp màn hình**, tối đa 2 phút mỗi bài.

**Quy trình cho mỗi tin** (mục tiêu dưới 1 phút)
1. Chép chữ. Ảnh thì dùng Google Lens, sau đó sửa lỗi OCR.
2. Ẩn danh theo bảng dưới **trước khi** dán vào Sheet.
3. Dán vào cột B. Giữ nguyên lỗi chính tả, teencode, không dấu.
4. Chọn `label`, `category`, `source`, `platform`, `annotator=A`; điền `is_hard_negative=0`, `needs_review=0`.
5. Có link bài viết công khai thì dán vào `source_url`. Không dán link trang cá nhân của nạn nhân.
6. Phân vân quá 15 giây → `needs_review=1`, làm tiếp.

**Chọn `source`**

| Tin lấy từ | `source` |
|---|---|
| Điện thoại, form, nhóm mạng xã hội | `community` |
| Ảnh hoặc trích nguyên văn trong bài báo | `news` |
| Ảnh hoặc trích nguyên văn từ ngân hàng | `bank_warning` |
| Tự viết lại từ mô tả | `team_written` (chỉ dùng cho train) |

**Ẩn danh**

| Gặp | Đổi thành | Ví dụ |
|---|---|---|
| Tên người | Tên giả thông dụng | "Anh Trần V. K." → "Anh Nam" |
| Số điện thoại | Số giả 10 chữ số | `0900000123` |
| Số tài khoản | Dãy số giả cùng độ dài | `1000000000123` |
| CCCD, địa chỉ nhà | Giá trị giả | "12 Đường A" |
| Tên ngân hàng, cơ quan, sàn TMĐT | **Giữ nguyên** | "Vietcombank" |
| Link lừa đảo | **Giữ nguyên** dạng chữ, không bấm | `vcb-xacminh.top` |
| Số tiền | **Giữ nguyên** | "200k" |

**Nếu gặp cả đoạn chat:** nhập mỗi tin một dòng, cùng `conversation_id` (`c01`, `c02`...), `turn_index` từ 1. Gán nhãn từng tin như bình thường, tin chào hỏi trong vụ lừa đảo vẫn là `0`. Mục tiêu phụ là 10 đoạn scam, không bắt buộc.

### Điểm kiểm tra 1 (11:50)

| Số tin đạt chuẩn sau 2 lượt | Làm gì |
|---|---|
| Từ 40 | Giữ mục tiêu 150 |
| 20–39 | Chuyển sang mức tối thiểu 90; ưu tiên loại có trong demo: `fake_job`, `impersonation_authority` |
| Dưới 20 | Như trên, và cho phép tối đa 30 tin `team_written`. Báo B ngay |

### Bước 3. Gán lại nhãn dataset (14:45–16:45)

**3.1. Đưa vào Sheet (10 phút)**
1. Mở [full_dataset.csv](https://raw.githubusercontent.com/trannguyenthaituan251209/vietnamese_sms_dataset/HEAD/full_dataset.csv), lưu về máy, rồi nhập vào một tab tạm.
2. Lọc `label = 1`, được 798 dòng. Chép cột `message` sang cột B của `dataset_relabel`.
3. **Không chép nhãn của họ**, vì "1" của họ gồm cả tin rác. Nhìn thấy nhãn cũ sẽ làm mình gán theo.
4. Dữ liệu → Dọn dẹp dữ liệu → Xoá dòng trùng lặp, chỉ chọn cột B.
5. Điền hàng loạt: E `public_dataset`, F `sms`, H `0`, I `A`, K `0`, J là link repo: `https://github.com/trannguyenthaituan251209/vietnamese_sms_dataset`.
6. Để nguyên `[PHONE]`, `[MONEY]`, `[BANK_ACC]`. B đổi token bằng script.

**3.2. Gán nhãn (110 phút, khoảng 7 tin/phút)**
1. Lượt nhanh: lọc theo từ khoá (`vay`, `game`, `đơn hàng`, `ngân hàng`...) để làm từng nhóm giống nhau.
2. Scam → `label=1` + `category`. Quảng cáo thật, không lừa → `label=0`, `none`, `is_hard_negative=1`.
3. Tin vô nghĩa hoặc spam người lớn không rõ ý đồ → chuyển sang tab `bo`.
4. Cứ 30 phút kiểm tra tiến độ. Đến 15:45 mà chưa được 350 tin thì nhờ B nhận 200 tin cuối.

### Bước 4. Gán chung với B (16:45–17:15)

1. B chọn ngẫu nhiên 100 tin, khoảng một nửa nghi scam, một nửa bình thường. Chép chữ vào cột A của cả `chung_A` và `chung_B`, cùng thứ tự.
2. Mỗi người điền nhãn vào cột B của tab mình. **Không xem tab của nhau, không bàn bạc.**
3. Xong cả hai thì tính ở `chung_A`:
```
D1 (tỉ lệ khớp):  =SUMPRODUCT(--(chung_A!B2:B101=chung_B!B2:B101))/100
D2 (khớp do may): =(COUNTIF(chung_A!B2:B101,1)*COUNTIF(chung_B!B2:B101,1)+COUNTIF(chung_A!B2:B101,0)*COUNTIF(chung_B!B2:B101,0))/10000
D3 (kappa):       =(D1-D2)/(1-D2)
```
4. Kappa ≥ 0.8: thống nhất các tin lệch rồi đi tiếp. Dưới 0.8: tìm loại hay lệch nhất, thêm quy tắc vào `LABELING_GUIDE.md`, rà lại đúng loại đó trong `scam_A` và `dataset_relabel`. Ghi kappa **lần đầu** vào progress, không tính lại sau khi đã bàn.

### Bước 5. Kiểm tra và bàn giao (17:15–17:40)

- [ ] Không còn `needs_review=1`: đã quyết hoặc chuyển sang `bo`
- [ ] Không còn dòng đỏ; `label`, `category`, `source`, `platform` không trống
- [ ] Tìm `0[0-9]{9}` (Ctrl+H, bật biểu thức chính quy): mọi số điện thoại đều là số giả
- [ ] Đọc lướt toàn bộ `scam_A` để tìm tên thật, địa chỉ, số tài khoản thật
- [ ] Không có tin nào giống Phụ lục A của `document.md`
- [ ] Đã xoá trùng trong từng tab
- [ ] Xuất từng tab ra CSV: `scam_A.csv`, `dataset_relabel.csv`, gửi B qua Drive riêng
- [ ] B chạy thử, xác nhận số dòng khớp và không lỗi dấu

**Không commit CSV lên GitHub** cho đến khi B kiểm tra ẩn danh lần hai.

### Bước 6. Synthetic (18:35–20:05)

**Chỉ bắt đầu khi B đã chia tập và gửi `train.csv`.** Dùng tin ngoài train sẽ làm lộ dữ liệu val/test, khiến điểm số cao giả.

1. Từ train, chọn 30 tin scam và 20 tin hard negative, ưu tiên loại còn ít.
2. Dán từng 5 tin vào một LLM với prompt:
```
Đây là dữ liệu để huấn luyện mô hình PHÁT HIỆN tin nhắn lừa đảo.
Với mỗi tin, viết 5 biến thể tiếng Việt, GIỮ NGUYÊN nhãn và ý đồ:
1 bản không dấu, 1 bản teencode, 1 bản đổi thương hiệu và số tiền,
1 bản ngắn hơn, 1 bản giọng lịch sự.
Chỉ dùng tên, số điện thoại, số tài khoản, tên miền giả.
Trả về CSV: so_thu_tu_goc,text
```
3. Duyệt từng tin. Bỏ tin gượng, lặp, hoặc đổi nghĩa khiến nhãn sai. Từ khoảng 250 tin giữ lại khoảng 200.
4. Điền `source=synthetic`, và `group_id` **giống hệt tin gốc**.
5. Giao B `synthetic.csv`. Tổng synthetic không quá 40% tập train.

### Bước 7. Phân tích lỗi (00:05–02:30)

1. Xin B danh sách tin sai trên **val**. Không mở tập test.
2. Đếm lỗi theo loại: bỏ sót loại nào, báo nhầm loại nào.
3. Nhãn của mình sai thì sửa và ghi vào progress.
4. Model yếu loại nào thì thêm tin mới loại đó, tổng tối đa 100 tin, **chỉ cho train**. Không chép hay viết lại tin trong val.
5. Giao B trước 02:30.

### Bước 8. Model card (02:30–03:05)

Viết phần dữ liệu cho `training/MODEL_CARD.md`: số tin theo `label`, `category`, `source`; kappa; cách ẩn danh; hạn chế (dữ liệu nhỏ, phần lớn là SMS); ghi nguồn dataset:
> Vietnamese SMS Dataset with Quality Assurance, Tran Nguyen Thai Tuan và cộng sự, 2026, CC BY 4.0, https://github.com/trannguyenthaituan251209/vietnamese_sms_dataset. Đã gán lại nhãn.

## 4. Phối hợp với B

| Giờ | A cần từ B | B cần từ A |
|---|---|---|
| 11:00 | Email để chia sẻ Sheet | Link Sheet |
| 11:50 | | Tốc độ thực tế, mức mục tiêu |
| 16:45 | 100 tin chung | Có mặt đúng giờ |
| 17:40 | Xác nhận file đọc được | `scam_A.csv`, `dataset_relabel.csv` |
| 18:35 | `train.csv` có `group_id` | |
| 20:05 | | `synthetic.csv` |
| 00:05 | Danh sách tin sai trên val | |
| 02:30 | | Tin bổ sung cho train |

## 5. Khi gặp sự cố

| Sự cố | Xử lý |
|---|---|
| Tìm không ra tin của một loại sau 15 phút | Chuyển loại khác, quay lại ở lượt 6 |
| 14:45 chưa đủ 150 tin | Dừng, sang bước 3. Dataset đem lại nhiều tin hơn |
| 16:45 chưa xong dataset | Bàn giao phần đã xong; dòng chưa đọc **không** đưa vào train |
| B chia tập trễ | Làm trước model card, không làm synthetic trước |
| Quá mệt | Giữ giờ ngủ, bỏ synthetic |

## 6. An toàn

- Không bấm link, không cài app, không trả lời kẻ lừa đảo.
- Chỉ dùng chat của người khác khi họ đồng ý.
- Không tự động cào Facebook hay Zalo.
- Không ghi nội dung tin nhắn vào `plan.md` hoặc `progress.md`, vì hai file này lên GitHub.
