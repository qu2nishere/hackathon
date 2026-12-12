#!/bin/bash
# macOS: nhấp đúp để cài thêm OCR (đọc chữ trong ảnh) rồi chạy server. Chỉ cần làm một lần;
# lần sau dùng run_server.command như bình thường.
cd "$(dirname "$0")" || exit 1
./run_server.sh --ocr "$@"
status=$?
echo
read -n 1 -s -r -p "Đã dừng (mã $status). Nhấn phím bất kỳ để đóng cửa sổ..."
