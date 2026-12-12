# ADR 003: Lọc sơ bộ trên trình duyệt trước khi gửi server
- Trạng thái: Chấp nhận — 12/12/2026
- Bối cảnh: Gửi mọi tin nhắn riêng tư lên server gây lo ngại quyền riêng tư và tốn tài nguyên.
- Quyết định: Mặc định chỉ gửi tin có điểm pre-filter ≥ 0.2, hoặc có link, hoặc có ảnh. Chế độ "Kiểm tra mọi tin" là tùy chọn.
- Hệ quả: Có thể bỏ sót tin lừa đảo không chứa từ khoá nào; chấp nhận để đổi lấy quyền riêng tư. Theo dõi tỉ lệ bỏ sót trên tập test.
