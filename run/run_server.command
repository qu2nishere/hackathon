#!/bin/bash
# macOS: nhấp đúp file này trong Finder để mở Terminal và chạy run_server.sh (cài + tải model + chạy server).
cd "$(dirname "$0")" || exit 1
./run_server.sh "$@"
status=$?
echo
read -n 1 -s -r -p "Đã dừng (mã $status). Nhấn phím bất kỳ để đóng cửa sổ..."
