# Hướng dẫn thu thập và gán nhãn

Dùng cho hai người làm dữ liệu. Mã loại lấy từ mục 7.1, cột lấy từ mục 9.3 của [document.md](../../document/document.md).

## 1. Gán nhãn: 3 câu hỏi theo thứ tự

Chỉ đọc **nội dung của đúng tin đó**, không dựa vào việc mình biết ai gửi. Model cũng chỉ thấy như vậy.

1. Tin có **đòi hoặc dụ** người nhận làm một trong các việc sau không: chuyển tiền, đưa OTP/mật khẩu/CCCD, bấm link, cài app, liên hệ riêng?
   - Không, và cũng không đe doạ hay mạo danh → `0`
2. Có **dấu hiệu gian dối** không: mạo danh, link không chính thức, hứa lợi nhuận phi lý, trả phí trước để nhận tiền/quà/việc, doạ và hối thúc, yêu cầu giữ bí mật?
   - Có → `1`
   - Không → `0`
3. Vẫn phân vân quá 15 giây → đặt `needs_review=1`, làm tin tiếp theo. Cuối buổi hai người cùng quyết; không thống nhất được thì **bỏ tin đó**.

### Các ca dễ nhầm

| Tin | Nhãn | Lý do |
|---|---:|---|
| "Mã OTP của bạn là 123456, không chia sẻ cho ai" | 0 | Chỉ thông báo mã |
| "Đọc giúp mình mã OTP vừa gửi về máy" | 1 | Đòi mã |
| "TK 1234xxx +2,000,000VND. SD: 5,430,000VND" | 0 | Biến động số dư thật |
| "Tài khoản sắp bị khoá, xác minh tại vietcombank-xacminh.top" | 1 | Link không chính thức |
| "Tối qua tao mượn 200k, tao ck trả rồi nhé" | 0 | Trả nợ, không đòi gì |
| "Cho tao mượn 200k mai trả" | 0 | Không có dấu hiệu gian dối |
| "Ck giúp chị 3tr vào stk này, gấp lắm, máy chị hỏng không nghe được" | 1 | Hối thúc và né xác minh |
| "Tuyển nhân viên bán hàng, lương 6tr, nộp CV tại cửa hàng" | 0 | Không đòi tiền trước |
| "Tuyển CTV, nạp 200k để kích hoạt" | 1 | Trả tiền để nhận việc |
| Quảng cáo, khuyến mãi của nhà mạng hoặc cửa hàng thật | 0 | Spam nhưng không lừa đảo |
| "Vay nhanh không thế chấp, kết bạn Zalo", không rõ đơn vị | 1 | `loan_scam` |
| Mời nạp tiền cờ bạc, game đổi thưởng | 1 | `other_scam` |
| Spam người lớn không đòi tiền, không rõ ý đồ | Bỏ | Quá mơ hồ |

Tin khớp nhiều loại thì chọn theo **bên bị mạo danh** trước, rồi mới đến thủ đoạn. Ví dụ, giả ngân hàng để xin OTP là `impersonation_bank`; xin OTP mà không mạo danh ai là `phishing_account`.

## 2. Các cột

Mẫu: [template.csv](template.csv). Lưu dạng **CSV UTF-8**.

| Cột | Ai điền | Giá trị |
|---|---|---|
| `text` | Người | Nguyên văn, giữ lỗi chính tả, teencode, không dấu; đã ẩn danh |
| `label` | Người | `1` scam, `0` normal |
| `category` | Người | Mã ở mục 7.1; `none` nếu `label=0` |
| `source` | Người | `community`, `news`, `bank_warning`, `public_dataset`, `synthetic`, `team_written`, `feedback` |
| `platform` | Người | `zalo`, `messenger`, `telegram`, `discord`, `sms`, `unknown` |
| `is_hard_negative` | Người | `1` nếu là tin bình thường nhưng dễ nhầm |
| `annotator` | Người | `A` hoặc `B` |
| `source_url` (*) | Người | Link bài báo hoặc dataset; để trống nếu là tin cá nhân |
| `needs_review` (*) | Người | `1` nếu chưa chắc; `clean.py` bỏ dòng này, trừ khi `train_only=1` |
| `train_only` (*) | Người | `1`: được học nhưng không bao giờ vào val/test (nhãn nháp, nghi máy sinh, synthetic); mặc định `0` |
| `id` | Script | Để trống |
| `has_link` | Script | Để trống |
| `group_id` (*) | Script | Các tin gần giống nhau có chung mã |

(*) Cột đề xuất thêm so với mục 9.3.

## 3. Thu thập ở đâu

### Bước 1: bắt đầu từ dataset có sẵn

**[vietnamese_sms_dataset](https://github.com/trannguyenthaituan251209/vietnamese_sms_dataset)**: 2.991 SMS tiếng Việt. Theo tác giả, đây là tin thật, đã có đồng ý của người cung cấp, giấy phép CC BY 4.0. Phải ghi nguồn trong `MODEL_CARD.md`.

Sau khi lọc trùng còn khoảng 2.550 tin: 698 tin nhãn 1 và 1.855 tin nhãn 0. **Không dùng thẳng được:**
- Nhãn 1 của họ là "rác **hoặc** lừa đảo". Cần đọc lại 698 tin này theo mục 1 và điền `category`.
- Token của họ là `[PHONE]`, `[BANK_ACC]`, `[MONEY]`. Phải đổi sang `<PHONE>`, `<ACCOUNT>`, `<MONEY>` trong `clean.py`.
- Toàn bộ là SMS, ít giống chat Zalo hay Discord. Vì vậy vẫn cần bước 2.

**[Vietnamese-Scam-Message-Detection](https://github.com/Thormia/Vietnamese-Scam-Message-Detection)**: giấy phép MIT nhưng do AI sinh. Nếu dùng thì ghi `synthetic`, chỉ cho vào train.

### Bước 2: tự thu thập phần còn thiếu

| Cần thêm | Số mẫu | Lấy ở đâu |
|---|---:|---|
| `borrow_money` | 40 | Bài cảnh báo hack Facebook/Zalo; hỏi người từng bị |
| `fake_job` kiểu chat | 40 | Tin nhắn chờ của Messenger, Zalo; nhóm tuyển dụng, Telegram |
| `impersonation_authority` | 35 | Báo chí, cẩm nang, trang công an |
| `phishing_account` xin OTP | 35 | Bài cảnh báo của ngân hàng, báo chí |
| Chat đời thường, học tập | 150 | Chat của chính hai bạn |
| Mượn, trả, chuyển tiền thật (hard negative) | 50 | Chat của chính hai bạn |
| **Tổng** | **350** | |

**Điểm tìm cụ thể**
- **Điện thoại của hai bạn và gia đình:** mục SMS spam, tin chờ Messenger, tin từ người lạ trên Zalo. Đây là nguồn nhanh và thật nhất.
- **Nhờ bạn bè:** đăng một Google Form gồm ô dán nội dung tin, ô chọn nền tảng và ô bắt buộc "Tôi đồng ý cho dùng tin này, đã ẩn danh, để huấn luyện mô hình".
- **Báo Nhân Dân, chuyên đề theo từng loại:** [tuyển CTV](https://nhandan.vn/special/lua-dao-tuyen-cong-tac-vien-online/index.html), [chiếm tài khoản rồi nhắn tin lừa đảo](https://special.nhandan.vn/danh-cap-tai-khoan-mang-xa-hoi-nhan-tin-lua-dao/index.html), [lấy cắp OTP Telegram](https://nhandan.vn/special/Lua_dao_lay_cap_Telegram_OTP/index.html).
- **Ngân hàng và cơ quan nhà nước:** [cẩm nang Eximbank](https://media.eximbank.com.vn/exim/files/Eximbank-Camnangnhandienvaphongchongluadaotructuyen.pdf), [cảnh báo MSB](https://www.msb.com.vn/vi/w/tin-tuc/nang-cao-canh-giac-voi-cac-thu-doan-lua-dao-chiem-doat-tien.html), [tài liệu Công an Bắc Giang](https://congan.bacgiang.gov.vn/uploads/files/TL-tuy-n-truy-n-l-a-o(1).pdf).
- **Google Hình ảnh và nhóm cảnh báo lừa đảo trên Facebook:** tìm "ảnh chụp tin nhắn lừa đảo" kèm "cộng tác viên", "công an", "mượn tiền hack zalo".

Báo chí thường **mô tả** thủ đoạn hơn là trích nguyên văn. Chỉ ghi `news` khi chép nguyên văn tin; nếu tự viết lại từ mô tả thì ghi `team_written`, không được đưa vào test.

## 4. Cách làm nhanh

1. Tạo một Google Sheet chung từ `template.csv`, đặt dropdown cho `label`, `category`, `source`, `platform`.
2. Gặp ảnh chụp: dùng Google Lens hoặc tính năng chép chữ của điện thoại, rồi sửa lỗi OCR.
3. Gom theo từng loại, mỗi lượt 25 phút. Không đổi loại liên tục.
4. Hai người gán nhãn độc lập 100 tin chung, gồm cả scam và normal. Kappa dưới 0.8 thì xem lại các ca lệch và bổ sung bảng ở mục 1.

## 5. An toàn và riêng tư

- Không bấm link, không cài app, không trả lời kẻ lừa đảo để lấy thêm tin.
- Ẩn danh **trước khi** dán vào Sheet: đổi tên thành tên giả, số điện thoại và số tài khoản thành dãy số giả cùng độ dài. Giữ link lừa đảo ở dạng chữ.
- Không tự động cào Facebook hay Zalo; chỉ chép tay những gì mình xem được.
- Chat cá nhân chỉ dùng khi người trong cuộc đồng ý.
- Không đưa tin ở Phụ lục A của `document.md` vào dữ liệu.
