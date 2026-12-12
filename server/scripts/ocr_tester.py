"""Local page to try the OCR by hand: upload, drop or paste images and see the text.

Run inside server/:  python scripts/ocr_tester.py   then open http://127.0.0.1:8502
Images stay in memory; nothing is saved or logged."""

import argparse
import io
import sys
import time
from pathlib import Path

import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse
from PIL import Image

SERVER_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVER_DIR))

from app.config import Settings  # noqa: E402
from app.services.ocr import OcrEngine  # noqa: E402

PAGE = """<!doctype html><html lang="vi"><meta charset="utf-8"><title>Test OCR</title>
<style>
body{font:16px sans-serif;max-width:900px;margin:20px auto;padding:0 12px}
#drop{border:3px dashed #888;padding:30px;text-align:center}
.item{display:flex;gap:14px;border-top:1px solid #ccc;padding:14px 0}
.item img{width:260px;max-height:420px;object-fit:contain;align-self:flex-start}
.item div{flex:1;min-width:0}.text{white-space:pre-wrap;overflow-wrap:anywhere;font-size:18px}
</style>
<h1>Test OCR lỏ lỏ</h1>
<div id="drop"><label>Chọn ảnh (nhiều tấm cũng được):
<input type="file" id="file" accept="image/*" multiple></label>
<p>hoặc kéo thả ảnh vào đây, hoặc Ctrl+V</p></div>
<div id="out"></div>
<script>
const out = document.getElementById('out'), input = document.getElementById('file');
let queue = Promise.resolve();
function add(files) {
  for (const f of files) {
    if (!f.type.startsWith('image/')) continue;
    const item = document.createElement('div'), img = document.createElement('img');
    const box = document.createElement('div'), info = document.createElement('b');
    const text = document.createElement('p');
    item.className = 'item'; text.className = 'text';
    img.src = URL.createObjectURL(f); img.alt = f.name; info.textContent = 'Đang đọc...';
    box.append(info, text); item.append(img, box); out.prepend(item);
    queue = queue.then(async () => {
      try {
        const r = await (await fetch('/ocr', {method: 'POST', body: f})).json();
        info.textContent = r.error || (r.ms / 1000).toFixed(1) + ' giây';
        text.textContent = r.error ? '' : r.text || '(không đọc được chữ nào)';
      } catch { info.textContent = 'Không gọi được server OCR'; }
    });
  }
}
input.onchange = () => { add(input.files); input.value = ''; };
document.ondragover = e => e.preventDefault();
document.ondrop = e => { e.preventDefault(); add(e.dataTransfer.files); };
document.onpaste = e => add(e.clipboardData.files);
</script></html>"""

app = FastAPI()


@app.get("/", response_class=HTMLResponse)
def page() -> str:
    return PAGE


@app.post("/ocr")
async def ocr(request: Request) -> JSONResponse:
    try:
        img = Image.open(io.BytesIO(await request.body())).convert("RGB")
    except Exception:
        return JSONResponse({"error": "File này không phải ảnh đọc được"}, status_code=400)
    img.thumbnail((1280, 1280))  # same limit as the extension
    start = time.perf_counter()
    text = await request.app.state.engine.read(img)
    return JSONResponse({"text": text, "ms": round((time.perf_counter() - start) * 1000)})


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8502)
    args = ap.parse_args()
    model_dir = SERVER_DIR / "models" / "vietocr"
    app.state.engine = OcrEngine(Settings(ocr_enabled=True, ocr_lazy=False, ocr_model_dir=str(model_dir)))
    print(f"OCR engine: {app.state.engine.kind} -> http://127.0.0.1:{args.port}")
    uvicorn.run(app, host="127.0.0.1", port=args.port, log_level="warning")
