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

## Demo chống lách (điểm nhấn kỹ thuật)

Kẻ lừa đảo đổi ký tự để lách bộ lọc. Gửi lần lượt các tin sau trong nhóm chat thử, cả hai đều phải bị gắn badge:

```bash
python - <<'EOF'
import httpx
for t in ["Bạn đọc giúp mình mã O\u200bT\u200bP vừa gửi về máy với",   # ký tự vô hình
          "Bạn đọc giúp mình mã ОТР vừa gửi về máy với",              # chữ Cyrillic
          "Xác minh tài khoản tại vietcornbank-xacminh[.]top"]:       # link viết né
    r = httpx.post("http://localhost:8000/v1/analyze", json={"text": t}).json()
    print(r["risk_level"], [x["code"] for x in r["reasons"]][:3])
EOF
```

Điểm cần nói: extension không lọc gì cả, mọi tin đến đều được gửi lên server; server chuẩn hoá chữ trước khi chạy luật và model, nên đổi ký tự không giúp kẻ lừa đảo lọt qua.
