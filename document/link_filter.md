# TẦNG LỌC LINK TRƯỚC MODEL

> Ngày 12/12/2026 · Trạng thái: **đã code vào server** · Liên quan: BE-13, BE-14, `document.md` mục 8.2

## 1. Ý tưởng
Mọi link được **bóc ra khỏi văn bản**: phần chữ (link thay bằng `urltoken`) luôn đưa vào model, còn link được quét và giám định tên miền riêng trong báo cáo link (`link_report`, `document.md` mục 7.1). Link chắc chắn giả mạo làm **kết luận chung** là **Nguy hiểm**, nhưng không còn bỏ qua model hay OCR (cập nhật 12/12/2026, v2.2).

Ví dụ: `truy cập ngay: https://abc-qua.xyz` → model đọc `truy cập ngay: urltoken`, link `https://abc-qua.xyz` xuống báo cáo link.

```
Tin nhắn / chữ OCR / mã QR ─► trích link
   ├─ không có link ───────────────────────────────► model + luật
   └─ có link ─► quét từng link
        ├─ CHẶN   (giả mạo rõ, nằm trong blacklist) ► model + luật vẫn chạy; kết luận chung NGUY HIỂM
        ├─ NGHI   (có dấu hiệu, chưa đủ chắc) ──────► model + luật, cộng điểm rủi ro của link
        ├─ LẠ     (không có dấu hiệu gì) ───────────► model + luật
        └─ TIN CẬY (đúng tên miền chính thức) ──────► model + luật, link không cộng điểm
```

**Link của trang đã biết được cắt khỏi tin trước khi vào model.** Nếu để lại, link sẽ thành `urltoken` và tự nó đẩy điểm lừa đảo lên.

| Link | Ví dụ | Đưa vào model |
|---|---|---|
| Chính thức hoặc phổ biến, quét tĩnh không thấy gì lạ | `shopee.vn`, `foody.vn`, `youtube.com` | Cắt |
| Link rút gọn, trang dựng web miễn phí | `bit.ly`, `abc.weebly.com`, `abc.vercel.app` | Thay bằng `urltoken` |
| Không có trong danh sách, hoặc giả mạo | `tiemhoa-quan3.com`, `vietc0mbank.com` | Thay bằng `urltoken` |

Cắt không có nghĩa là trang đó an toàn tuyệt đối: link vẫn được quét và cộng điểm như bình thường, luật (`rules.py`) vẫn chạy trên tin gốc. Tin chỉ có link, không có chữ, thì không chạy model (`text_report.skipped_reason`, `text_analysis = null`), phần quét link quyết định. Link viết né (`abc[.]xyz`, `hxxp://`, `abc dot store`) cũng được bóc ra (`link_extract.mask_links`). Luật `RULE_LOGIN_BAIT` bắt kiểu "đăng nhập để bình chọn / nhận quà" kèm link không thuộc nhóm bị cắt.

**Tin có link tin cậy vẫn phải qua model.** Kẻ lừa đảo hay gửi kèm link thật, ví dụ "Chuyển phí vào STK…, xem tại vietcombank.com.vn".

## 2. Danh sách tên miền
File `server/app/data/ten_mien_tin_nhiem.csv`, 15.062 tên miền (3.215 đuôi `.vn`). Cột `muc` quyết định cách dùng:

| `muc` | Số dòng | Ý nghĩa | Server dùng thế nào |
|---|---|---|---|
| `chinh_thuc` | 2.741 | Chọn tay và mở thử trang, hoặc có cơ sở từ Wikidata, Tranco, đuôi `.gov.vn`/`.edu.vn` | TIN CẬY |
| `pho_bien` | 11.186 | Nhiều người truy cập theo Tranco | Chỉ để **giảm báo nhầm**, không coi là an toàn |
| `can_kiem_tra` | 1.132 | Chỉ một nguồn, hoặc trang không mở được | Chưa dùng, cần người xem |
| `rut_gon` | 3 | Link rút gọn | Mở ra rồi quét link đích |

- `thuong_hieu`: tên dài, riêng biệt (`vietcombank`, `lazada`). Nằm trong tên miền khác là chặn.
- `thuong_hieu_yeu`: tên ngắn, thông dụng hoặc quốc tế (`acb`, `momo`, `airbnb`). Cần thêm dấu hiệu khác mới chặn.
- `nguoi_dung_tu_dang = 1`: ai cũng đăng nội dung được (`t.me`, `zalo.me`, `facebook.com`, `sites.google.com`…). Link tới đây không bị cộng điểm, nhưng vẫn bị xét đuôi `.apk`.

**Nguồn:** Tranco (bảng xếp hạng, 12/12/2026), Wikidata (trường "website chính thức", giấy phép CC0), danh sách thương hiệu chọn tay.
**Tín Nhiệm Mạng:** không cào, vì `robots.txt` của trang cấm bot lấy các trang phân trang. Muốn có danh bạ này thì liên hệ NCSC xin, hoặc tra tay.

## 3. Luật quét một link
Xét từ trên xuống, dừng ở luật đầu tiên khớp.

| # | Điều kiện | Kết quả | Ví dụ |
|---|---|---|---|
| 1 | Blacklist hoặc Google Safe Browsing | CHẶN | |
| 2 | Tên miền gốc là `chinh_thuc` | TIN CẬY | `vietcombank.com.vn` |
| 3 | Ký tự giả chữ Latin và ra tên thương hiệu | CHẶN | `аmazon.com` (а Cyrillic) |
| 4 | Tên ở cột `thuong_hieu`, hoặc sai 1 ký tự, nằm trong tên miền khác | CHẶN | `vietc0mbank.com`, `lazada.saigoncenter.com` |
| 5 | Tên ở cột `thuong_hieu_yeu` (`acb`, `momo`, `visa`, `airbnb`…) | CHẶN nếu kèm đuôi lạ, từ dụ (`nhanqua`, `xacminh`…) hoặc số thay chữ (`faceb00k`), không thì NGHI | `momo-nhanqua.xyz` / `shb.com-sl.info` |
| 6 | `.gov.vn` nằm giữa tên miền khác | CHẶN | `hanoi.gov.vn.abc.com` |
| 7 | Dùng IP, punycode khác, đuôi lạ, tải `.apk`, tên miền dưới 30 ngày | Cộng điểm: từ 0,3 là NGHI, từ 0,6 là CHẶN | `http://103.1.2.3/login` |
| 8 | Còn lại | LẠ | `quanan.com` |

Lưu ý:
- So bằng **tên miền gốc**, không so chuỗi con. `vietcombank.com.vn.abc.top` có tên miền gốc là `abc.top`.
- Web ở mức `pho_bien` chỉ bị xét phần subdomain, vì đó là phần người dùng tự đặt được (`vietcombank.github.io`).
- Tuổi tên miền (WHOIS) tốn 0,4–1,3 giây và hay lỗi với `.vn`. Chỉ gọi khi luật tĩnh chưa kết luận, và chạy song song với model.

## 4. Kết quả đo trên code thật

Chỉ dùng luật tĩnh, không gọi mạng. Mỗi link mất khoảng 0,1 mili giây.

| Phép thử | Trước đây | Hiện tại |
|---|---|---|
| 25 link phải báo Nguy hiểm | 9 | **25** |
| 23 link giả khác | 12 bị nghi hoặc chặn | **20** (17 chặn, 3 nghi); 3 link còn lại đưa qua model |
| 8 link an toàn | 8 đạt | 8 đạt |
| 2.741 tên miền chính thức | báo nhầm 22 | 0 |
| 98.815 web phổ biến ngoài danh sách | không chặn web nào (thử 1/5) | chặn 19 (0,02%), có cả trang nhái thật như `go0gles.cc` |

- Luật được viết và chỉnh khi đã xem các bộ link này, nên kết quả trên link mới có thể thấp hơn.
- Còn chặn nhầm vài trang thật ở nước ngoài chưa có trong danh sách, ví dụ `shopee.cn`, `shopeepay.ph`, `citicbank.com`. Gặp thêm thì bổ sung vào CSV.

## 5. Cách bảo trì
- **Báo nhầm một trang thật:** thêm dòng vào `ten_mien_tin_nhiem.csv` với `muc = chinh_thuc`. Trang mà ai cũng đăng bài được thì đặt `nguoi_dung_tu_dang = 1`.
- **Thêm thương hiệu cần bảo vệ:** tên dài, riêng biệt ghi ở `thuong_hieu`; tên ngắn, thông dụng hoặc quốc tế ghi ở `thuong_hieu_yeu`.
- **Chặn hẳn một tên miền:** thêm vào `blacklist_domains.txt`.
- Sau khi sửa, chạy `pytest -q tests/test_link_filter.py tests/test_url_checker.py`.

## 6. Chưa làm
- Xem lại 1.132 dòng `can_kiem_tra`.
- Blacklist thật: file hiện chỉ có tên miền mẫu. Google Safe Browsing cần `GSB_API_KEY`.
