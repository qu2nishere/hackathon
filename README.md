# ScamShield — Cảnh báo lừa đảo qua tin nhắn

Chrome Extension + Server FastAPI + Model NLP tiếng Việt, cảnh báo tin nhắn, hình ảnh và đường link
lừa đảo trên Zalo Web, Facebook Messenger, Instagram (tin nhắn Direct) và Discord.

**Kiến trúc: client mỏng, server quyết định.** Extension gửi mọi tin nhắn đến lên server và chỉ hiển thị
kết quả. Server chuẩn hoá chữ chống lách, tự trích link, chạy luật + model + kiểm tra link + OCR/QR và quyết
định mức cảnh báo. Xem [docs/adr/004-server-side-decision.md](docs/adr/004-server-side-decision.md).

- Đặc tả: [document/document.md](document/document.md)
- Bản dựng codebase: [document/codebase.md](document/codebase.md)
- Luật cho AI agent: [AGENTS.md](AGENTS.md) · Skill: [agent/hackathon_skills.md](agent/hackathon_skills.md)
- Tiến độ: [PROGRESS.md](PROGRESS.md)

## Chạy nhanh
```bash
# Server — một lệnh: tạo .venv, cài thư viện, tạo .env, tải model từ Hugging Face, chạy server
run/run_server.sh                                # Windows: run\run_server.bat
#   --no-pull: không tải lại model | --setup: chỉ cài, không chạy | Swagger: http://localhost:8000/docs
# (test/lint thêm: pip install -r requirements-dev.txt)

# Extension
cd extension && npm install && npm run dev       # WXT tự mở Chrome có nạp extension
```

## Cấu trúc
`extension/` · `server/` · `training/` · `demo/` · `document/` · `docs/adr/` · `agent/`
