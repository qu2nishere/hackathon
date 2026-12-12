# KẾ HOẠCH: TẦNG LỌC LINK TRƯỚC MODEL

> Ngày 12/12/2026 · Trạng thái: **đề xuất, chưa code vào server** · Liên quan: BE-13, BE-14, `document.md` mục 8.2

## 1. Ý tưởng
Tin có link thì quét link trước. Link chắc chắn giả mạo → báo **Nguy hiểm** ngay, không chạy model. Còn lại mới chạy model.

```
Tin nhắn / chữ OCR / mã QR ─► trích link
   ├─ không có link ───────────────────────────────► model + luật
   └─ có link ─► quét từng link
        ├─ CHẶN   (giả mạo rõ, nằm trong blacklist) ► NGUY HIỂM, bỏ qua model
        ├─ NGHI   (có dấu hiệu, chưa đủ chắc) ──────► model + luật, cộng điểm rủi ro của link
        ├─ LẠ     (không có dấu hiệu gì) ───────────► model + luật
        └─ TIN CẬY (đúng tên miền chính thức) ──────► model + luật, link không cộng điểm
```

**Link tin cậy vẫn phải qua model.** Kẻ lừa đảo hay gửi kèm link thật, ví dụ "Chuyển phí vào STK…, xem tại vietcombank.com.vn".

## 2. Danh sách tên miền
File `server/app/data/ten_mien_tin_nhiem.csv` (server chưa đọc file này), 15.062 tên miền (3.215 đuôi `.vn`). Cột `muc` quyết định cách dùng:

| `muc` | Số dòng | Ý nghĩa | Server dùng thế nào |
|---|---|---|---|
| `chinh_thuc` | 2.741 | Chọn tay và mở thử trang, hoặc có cơ sở từ Wikidata, Tranco, đuôi `.gov.vn`/`.edu.vn` | TIN CẬY |
| `pho_bien` | 11.186 | Nhiều người truy cập theo Tranco | Chỉ để **giảm báo nhầm**, không coi là an toàn |
| `can_kiem_tra` | 1.132 | Chỉ một nguồn, hoặc trang không mở được | Chưa dùng, cần người xem |
| `rut_gon` | 3 | Link rút gọn | Mở ra rồi quét link đích |

- `thuong_hieu`: từ khoá để dò giả mạo, có ở 251 tên miền cốt lõi (ngân hàng, ví, sàn, vận chuyển, cơ quan nhà nước…).
- `nguoi_dung_tu_dang = 1`: ai cũng đăng nội dung được (`t.me`, `zalo.me`, `facebook.com`, `sites.google.com`…). Các trang này **không được xếp TIN CẬY**, chỉ xếp LẠ.

**Nguồn:** Tranco (bảng xếp hạng, 12/12/2026), Wikidata (trường "website chính thức", giấy phép CC0), danh sách thương hiệu chọn tay.
**Tín Nhiệm Mạng:** không cào, vì `robots.txt` của trang cấm bot lấy các trang phân trang. Muốn có danh bạ này thì liên hệ NCSC xin, hoặc tra tay.

## 3. Luật quét một link
Xét từ trên xuống, dừng ở luật đầu tiên khớp.

| # | Điều kiện | Kết quả | Ví dụ |
|---|---|---|---|
| 1 | Blacklist hoặc Google Safe Browsing | CHẶN | |
| 2 | Tên miền gốc là `chinh_thuc` | TIN CẬY (LẠ nếu người dùng tự đăng được) | `vietcombank.com.vn` |
| 3 | Ký tự giả chữ Latin và ra tên thương hiệu | CHẶN | `аmazon.com` (а Cyrillic) |
| 4 | Thương hiệu **Việt Nam** hoặc tên gần giống nằm trong tên miền khác | CHẶN | `vietc0mbank.com`, `lazada.saigoncenter.com` |
| 5 | Thương hiệu tên ngắn hoặc là từ thông dụng (`acb`, `momo`, `tiki`, `visa`…) | CHẶN nếu kèm đuôi lạ hoặc từ dụ (`nhanqua`, `xacminh`…), không thì NGHI | `momo-nhanqua.xyz` / `shb.com-sl.info` |
| 6 | Thương hiệu **quốc tế** trong tên miền khác | NGHI, hoặc CHẶN nếu kèm dấu hiệu như luật 5 | `airbnb.fr` là thật |
| 7 | Dùng IP, punycode khác, đuôi lạ, tải `.apk`, tên miền dưới 30 ngày | NGHI | `http://103.1.2.3/login` |
| 8 | Còn lại | LẠ | `quanan.com` |

Lưu ý:
- So bằng **tên miền gốc**, không so chuỗi con. `vietcombank.com.vn.abc.top` có tên miền gốc là `abc.top`.
- Lazada, Shopee… được coi là thương hiệu Việt Nam vì hay bị giả ở đây; tên miền các nước của họ đã có trong danh sách.
- Tuổi tên miền (WHOIS) tốn 0,4–1,3 giây và hay lỗi với `.vn`. Chỉ gọi khi luật 1–6 chưa kết luận.

## 4. Kết quả chạy thử
Bản nháp chạy ngoài server, không gọi mạng. Bản nháp **chưa tách luật 4 và 6** (chặn cả thương hiệu quốc tế) và **chưa hạ mức trang người dùng tự đăng**.

| Phép thử | Server hiện tại | Luật nháp |
|---|---|---|
| 25 link phải báo Nguy hiểm | 9 | **25** |
| 23 link không được báo An toàn | 12 đạt | **21 đạt**, 2 link xếp LẠ (đưa qua model) |
| 8 link an toàn | 8 đạt | 8 đạt |
| 2.741 tên miền chính thức | báo nhầm 22 | không báo nhầm (có sẵn trong danh sách) |
| 98.815 web phổ biến ngoài danh sách | không chặn web nào (thử 1/5 số web) | **chặn nhầm nhiều nhất 255 (0,26%)** |

- Trong 255 web bị chặn, 60 web đầu đã xem chủ yếu là thương hiệu quốc tế (`airbnb.fr`, `hsbc.co.uk`). Luật 6 nhằm giảm nhóm này, cần đo lại.
- Từ khoá quá ngắn gây nhầm: `icloud` khớp `huaweicloud`. Cần so theo từng cụm từ hoặc có danh sách ngoại lệ.
- Luật được viết khi đã xem bộ 57 link, nên kết quả trên link mới có thể thấp hơn.

## 5. Việc cần làm

| # | Việc | File | Ước lượng |
|---|---|---|---|
| 1 | Xem lại 251 dòng có `thuong_hieu`, bổ sung tên miền thiếu | CSV | 30 phút |
| 2 | Đọc CSV khi khởi động, thay `brand_domains.json` và `whitelist_domains.txt` | `url_checker.py` | 30 phút |
| 3 | Viết luật 2–8, thêm cờ `HOMOGRAPH` | `url_checker.py`, `fusion.py` | 1,5 giờ |
| 4 | Quét link trước; có link bị CHẶN thì trả kết quả ngay, không gọi model và OCR | `pipeline.py` | 45 phút |
| 5 | Đưa 57 link và các ca ở mục 3 vào test, đo lại số chặn nhầm | `tests/` | 45 phút |
| 6 | Sửa luồng xử lý, ghi rõ `text_analysis` là `null` khi bị chặn từ link | `document.md` mục 7, 8.2 | 15 phút |

Việc 4 đổi thứ tự chạy: tin có link lạ sẽ chờ quét link xong mới chạy model. Phần quét không gọi mạng rất nhanh, nên chỉ chờ phần này; mở link rút gọn, WHOIS và Safe Browsing vẫn chạy song song với model.
