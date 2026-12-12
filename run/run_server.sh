#!/usr/bin/env bash
# ScamShield server — cài đặt, tải model và chạy (macOS / Linux). Chạy lại bao nhiêu lần cũng được.
#   run/run_server.sh             cài thư viện + tải model + chạy server
#   run/run_server.sh --no-pull   bỏ qua bước tải model
#   run/run_server.sh --setup     chỉ cài + tải model, không chạy server
#   run/run_server.sh --ocr       cài thêm OCR (PyTorch CPU, EasyOCR, VietOCR) để đọc chữ trong ảnh (~1 GB, một lần)
#   PORT=9000 run/run_server.sh   đổi cổng (mặc định 8000)
set -euo pipefail
SCRIPT="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
cd "$(dirname "$0")/../server"   # script nằm ở run/, server ở ../server

PULL=1
RUN=1
OCR=0
for arg in "$@"; do
  case "$arg" in
    --no-pull) PULL=0 ;;
    --setup) RUN=0 ;;
    --ocr) OCR=1 ;;
    -h|--help) sed -n '2,7p' "$SCRIPT"; exit 0 ;;
    *) echo "Tham số không hợp lệ: $arg (xem run/run_server.sh --help)"; exit 2 ;;
  esac
done
PORT="${PORT:-8000}"
IS_311='import sys; sys.exit(sys.version_info < (3, 11))'

if [ ! -x .venv/bin/python ]; then
  echo "[1/4] Tạo môi trường ảo .venv ..."
  PY=""
  for cand in python3.12 python3.11 python3.13 python3 python; do
    if command -v "$cand" >/dev/null 2>&1 && "$cand" -c "$IS_311" 2>/dev/null; then PY="$cand"; break; fi
  done
  if [ -z "$PY" ]; then
    echo "LỖI: cần Python 3.11 trở lên (https://www.python.org/downloads/ hoặc 'brew install python@3.12')."
    exit 1
  fi
  "$PY" -m venv .venv
else
  echo "[1/4] Dùng môi trường ảo .venv có sẵn"
fi
VPY=.venv/bin/python
if ! "$VPY" -c "$IS_311"; then
  echo "LỖI: .venv đang dùng Python cũ hơn 3.11. Xoá thư mục server/.venv rồi chạy lại."
  exit 1
fi

echo "[2/4] Cài thư viện (requirements.txt) ..."
"$VPY" -m pip install -q --upgrade pip
"$VPY" -m pip install -r requirements.txt
if [ "$OCR" = 1 ]; then
  echo "      Cài OCR: PyTorch CPU + EasyOCR + VietOCR (lần đầu mất vài phút) ..."
  if [ "$(uname -s)" = Darwin ]; then
    "$VPY" -m pip install torch torchvision            # bản cho Mac đã là CPU/MPS
  else
    "$VPY" -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
  fi
  "$VPY" -m pip install -r requirements-ocr.txt
  "$VPY" -m pip install --no-deps vietocr==0.3.13      # kèm phụ thuộc thì đòi pillow cũ, không build được
  [ -f models/vietocr/weights.pth ] || "$VPY" scripts/download_vietocr.py
  echo "      OCR sẵn sàng. Mẹo demo: đặt OCR_LAZY=false trong .env để nạp OCR ngay khi khởi động."
elif ! "$VPY" -c "import easyocr, vietocr" 2>/dev/null; then
  echo "      (Chưa cài OCR: server sẽ không đọc chữ trong ảnh. Chạy kèm --ocr để cài.)"
fi
if [ -f .env ]; then
  echo "      Giữ nguyên .env hiện có"
else
  cp .env.example .env
  echo "      Đã tạo .env từ .env.example"
fi

if [ "$PULL" = 1 ]; then
  echo "[3/4] Tải model từ Hugging Face (HF_MODEL_REPO / HF_MODEL_REVISION trong .env) ..."
  if ! "$VPY" scripts/pull_model.py; then
    echo "CẢNH BÁO: không tải được model — server dùng file có sẵn trong models/ hoặc chạy chế độ rules-only."
  fi
else
  echo "[3/4] Bỏ qua tải model (--no-pull)"
fi

if [ "$RUN" = 0 ]; then
  echo "Xong. Chạy server: run/run_server.sh --no-pull"
  exit 0
fi
if command -v lsof >/dev/null 2>&1 && lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "LỖI: cổng $PORT đang có chương trình khác dùng (thường là server cũ vẫn đang chạy)."
  echo "  Tắt server cũ (Ctrl+C ở cửa sổ đó) hoặc chạy: lsof -ti tcp:$PORT | xargs kill"
  echo "  Hoặc dùng cổng khác: PORT=8001 run/run_server.sh --no-pull"
  exit 1
fi
echo "[4/4] Server chạy tại http://localhost:$PORT  (kiểm tra: http://localhost:$PORT/health — Ctrl+C để dừng)"
exec "$VPY" -m uvicorn app.main:app --reload --port "$PORT"
