# ADR 004: Client mỏng, server quyết định toàn bộ
- Trạng thái: Chấp nhận — 12/12/2026 (thay thế ADR 003)

## Bối cảnh
- Bộ lọc từ khoá ở client (ADR 003) bị lách dễ dàng: ký tự vô hình, chữ full-width, chữ toán học, chữ Cyrillic/Greek trông giống chữ Latin. Tin lọt bộ lọc thì server không bao giờ thấy.
- Trích link bằng regex ở client cắt sai tên miền Unicode: `vietcombаnk.com` (chữ `а` Cyrillic) thành `nk.com`, khiến server kiểm tra nhầm tên miền.
- Luật, ngưỡng và cách chống lách cần sửa liên tục khi gặp mẫu lừa đảo mới. Đặt ở client thì mỗi lần sửa phải phát hành lại extension.

## Quyết định
1. **Client chỉ thu thập và hiển thị.** Gửi mọi tin nhắn đến (văn bản gốc, `href` của thẻ `<a>`, ảnh) lên server. Chỉ bỏ qua theo điều kiện không dựa trên nội dung: tin của chính người dùng, tin rỗng, tin đã gửi, nền tảng bị tắt, chưa đồng ý quyền riêng tư.
2. **Server là nơi quyết định duy nhất:** chuẩn hoá chống lách (`normalize_text`), tự trích link từ văn bản (`link_extract.py`), luật, model, kiểm tra link, OCR/QR, tổng hợp điểm, quyết định mức rủi ro.
3. API bỏ trường `client.mode`, `client.prefilter_score`. Server bỏ qua trường thừa để extension bản cũ vẫn chạy.

## Hệ quả
- **Tốt:** kẻ lừa đảo không lách được bằng cách đổi ký tự; sửa luật chỉ cần deploy server; client đơn giản hơn (bỏ `prefilter/`).
- **Quyền riêng tư:** server nhận nội dung mọi tin đến thay vì chỉ tin đáng ngờ. Bù lại bằng: màn hình đồng ý nói rõ điều này, server không lưu nội dung (cache chỉ lưu hash → kết quả, TTL 10 phút, đã bỏ `ocr_text`), không gửi tên/avatar/ID hội thoại, không gửi tin của chính người dùng, HTTPS bắt buộc (client từ chối địa chỉ máy chủ `http://` trừ localhost).
- **Tải server tăng:** bù bằng cache theo hash ở cả client và server, hàng đợi tối đa 3 request song song ở client, rate limit 300/phút, chỉ quét 20 tin gần nhất khi mở cuộc trò chuyện.
- **Nhóm model:** `PREPROCESS_VERSION` tăng lên `"2"` vì `clean_text` gọi `normalize_text` trước. Model phải huấn luyện trên bản này.
