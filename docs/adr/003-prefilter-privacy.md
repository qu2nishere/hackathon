# ADR 003: Lọc sơ bộ trên trình duyệt trước khi gửi server
- Trạng thái: **Đã thay thế bởi ADR 004** — 12/12/2026
- Bối cảnh: Gửi mọi tin nhắn riêng tư lên server gây lo ngại quyền riêng tư và tốn tài nguyên.
- Quyết định (cũ): Mặc định chỉ gửi tin có điểm pre-filter ≥ 0.2, hoặc có link, hoặc có ảnh. Chế độ "Kiểm tra mọi tin" là tùy chọn.
- Hệ quả (cũ): Có thể bỏ sót tin lừa đảo không chứa từ khoá nào; chấp nhận để đổi lấy quyền riêng tư.
- Lý do thay thế: kiểm thử ngày 12/12/2026 cho thấy kẻ lừa đảo lách được bộ lọc ở client chỉ bằng cách đổi ký tự (ký tự vô hình `O\u200bT\u200bP`, chữ full-width `ＯＴＰ`, chữ Cyrillic `ОТР`). Tin lọt bộ lọc thì không bao giờ tới được server. Xem ADR 004.
