# Kịch bản Demo — ScamShield

Xem kịch bản 5 phút ở `document/document.md` mục 16 và checklist ở Phụ lục B.

## Chạy kiểm tra nhanh toàn bộ mẫu vào API

```bash
python demo/send_samples.py
```

Hoặc gửi tới URL máy chủ khác:

```bash
SCAMSHIELD_API_URL=http://localhost:8000 python demo/send_samples.py
```

> Ca 3 và 9 trong `demo/sample_messages.json` là ca khó (mượn tiền). Nếu model nhầm, đây là ví dụ tốt để phân tích Precision/Recall khi thuyết trình.
