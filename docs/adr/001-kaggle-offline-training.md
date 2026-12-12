# ADR 001: Kaggle chỉ dùng để huấn luyện offline
- Trạng thái: Chấp nhận — 12/12/2026
- Bối cảnh: Ý tưởng ban đầu là server "gọi Kaggle" để lấy kết quả. Kaggle Notebook không phải dịch vụ suy luận, không có API realtime.
- Quyết định: Huấn luyện trên Kaggle → xuất ONNX INT8 → đẩy Hugging Face Hub → server tải về và nạp vào RAM khi khởi động.
- Hệ quả: Độ trễ thấp, chạy CPU được. Cập nhật model = đẩy phiên bản mới lên Hub và khởi động lại server.
