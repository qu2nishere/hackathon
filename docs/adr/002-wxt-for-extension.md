# ADR 002: Dùng WXT làm framework build extension
- Trạng thái: Chấp nhận — 12/12/2026
- Phương án: Vite + CRXJS, WXT, Plasmo, tự cấu hình Vite.
- Quyết định: WXT — hỗ trợ MV3, hot reload, React module, `browser` API thống nhất, test với Vitest qua `wxt/testing`.
- Hệ quả: Cấu trúc thư mục theo quy ước WXT (`src/entrypoints/*`). Biến môi trường phải có tiền tố `WXT_`.
