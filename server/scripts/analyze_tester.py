"""Local page to try the whole server by hand: link filter, text model, rules and OCR.

Run inside server/:  python scripts/analyze_tester.py   then open http://127.0.0.1:8503
Text model, first one found: --model folder, server/models, training/outputs/*onnx*, temporary baseline.
It runs the real app, so the page shows exactly what /v1/analyze returns to the extension."""

import argparse
import os
import sys
from pathlib import Path

import uvicorn
from fastapi.responses import HTMLResponse

SERVER_DIR = Path(__file__).resolve().parents[1]
OUTPUTS = SERVER_DIR.parent / "training" / "outputs"
BASELINE = OUTPUTS / "baseline_v1" / "baseline.joblib"

PAGE = """<!doctype html><html lang="vi"><meta charset="utf-8"><title>Test ScamShield</title>
<style>
body{font:16px sans-serif;max-width:860px;margin:20px auto;padding:0 12px}
textarea{width:100%;height:110px;font:inherit;box-sizing:border-box}
button{font:inherit;padding:6px 14px;margin:4px 4px 4px 0;cursor:pointer}
.card{border:1px solid #bbb;border-left:10px solid #999;padding:10px 14px;
margin:14px 0;overflow-wrap:anywhere}
.safe{border-left-color:#2a9d4a}.suspicious{border-left-color:#e6a100}.dangerous{border-left-color:#d62828}
.card h2{margin:0 0 6px}.card p{margin:6px 0}.card img{max-width:180px;max-height:180px}
.small{color:#555;font-size:14px}
</style>
<h1>Test ScamShield lỏ lỏ</h1>
<p class="small" id="health">Đang hỏi server...</p>
<textarea id="text" placeholder="Dán tin nhắn vào đây (Ctrl+Enter để gửi, dán được cả ảnh)"></textarea>
<p><input type="file" id="file" accept="image/*" multiple> <span id="picked"></span></p>
<button id="send"><b>Kiểm tra</b></button>
<p class="small">Tin mẫu: <span id="samples"></span></p>
<div id="out"></div>
<script>
const $ = id => document.getElementById(id);
const pct = p => Math.round(p * 100) + '% lừa đảo';
const LEVEL = {safe: 'AN TOÀN', suspicious: 'ĐÁNG NGỜ', dangerous: 'NGUY HIỂM'};
const SAMPLES = {
  'Link giả': 'Vietcombank: tài khoản bị khoá, xác minh tại vietc0mbank.com',
  'Lazada lạ': 'Săn sale tại lazada.saigoncenter.com nha',
  'Link thật': 'Xem lãi suất ở https://vietcombank.com.vn nhé',
  'Lừa + link thật': 'Tuyển CTV làm tại nhà 500k/ngày, đặt cọc 200k, xem tại https://vietcombank.com.vn',
  'Xin OTP': 'Bạn đọc giúp mình mã OTP vừa gửi về máy với, mình gửi nhầm số',
  'Bình thường': 'Chiều nay 5h đi ăn lẩu không mày',
};
let files = [];
function line(box, text, tag = 'p', cls = '') {
  const e = document.createElement(tag); e.textContent = text; e.className = cls; box.append(e); return e;
}
function pick(list) {
  files = [...list].filter(f => f.type.startsWith('image/')).slice(0, 3);
  $('picked').textContent = files.length ? files.length + ' ảnh đã chọn' : '';
}
async function toPayload(file) {  // same limit as the extension: longest side 1280 px
  const bmp = await createImageBitmap(file), k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  return {data: c.toDataURL('image/jpeg', 0.88).split(',')[1], mime: 'image/jpeg'};
}
async function send() {
  const text = $('text').value.trim(), sent = files;
  if (!text && !sent.length) return;
  const card = document.createElement('div'); card.className = 'card'; $('out').prepend(card);
  const title = line(card, 'Đang kiểm tra...', 'h2');
  if (text) line(card, '“' + text + '”');
  for (const f of sent) {
    const i = document.createElement('img'); i.src = URL.createObjectURL(f); card.append(i);
  }
  $('file').value = ''; pick([]);
  try {
    const images = await Promise.all(sent.map(toPayload));
    const res = await fetch('/v1/analyze', {method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({platform: 'unknown', text, images})});
    const r = await res.json();
    if (!res.ok) {
      title.textContent = 'Lỗi ' + res.status + ': ' + (r.error?.message || 'server từ chối');
      return;
    }
    card.classList.add(r.risk_level);
    title.textContent = LEVEL[r.risk_level] + ' (' + Math.round(r.risk_score * 100) + '/100)';
    const blocked = r.url_analysis.some(u => u.risk_level === 'dangerous');
    if (r.text_analysis) line(card, 'Model chấm chữ: ' + pct(r.text_analysis.scam_probability));
    else if (blocked) line(card, 'Bị chặn từ tầng lọc link, không chạy model cho tin này');
    for (const x of r.reasons) line(card, '• ' + x.message);
    for (const u of r.url_analysis) {
      const flags = u.flags.length ? ' [' + u.flags.join(', ') + ']' : '';
      line(card, 'Link ' + u.domain + ': ' + LEVEL[u.risk_level] + flags);
    }
    for (const a of r.image_analysis) {
      line(card, 'Chữ trong ảnh ' + (a.index + 1) + ': ' + (a.ocr_text || '(không đọc được chữ nào)'));
      line(card, 'Model chấm ảnh: ' + pct(a.scam_probability), 'p', 'small');
    }
    line(card, r.advice, 'p', 'small');
    line(card, r.processing_ms + ' ms, model: ' + r.model_version, 'p', 'small');
  } catch { title.textContent = 'Không gọi được server'; }
}
for (const [name, text] of Object.entries(SAMPLES))
  line($('samples'), name, 'button').onclick = () => { $('text').value = text; send(); };
$('send').onclick = send;
$('file').onchange = e => pick(e.target.files);
$('text').onkeydown = e => { if (e.key === 'Enter' && e.ctrlKey) send(); };
document.onpaste = e => { if (e.clipboardData.files.length) pick(e.clipboardData.files); };
fetch('/health').then(r => r.json()).then(h => {
  let model = h.model_loaded ? h.model_version : 'chưa có, chỉ chạy luật';
  if (model.includes('baseline')) model += ' (MODEL TẠM, chưa phải model train chính thức)';
  $('health').textContent = 'Model: ' + model + ' · OCR: ' + (h.ocr_loaded ? 'sẵn sàng' : 'chưa nạp');
});
</script></html>"""


def has_onnx(folder: Path) -> bool:
    return (folder / "model.int8.onnx").exists() or (folder / "model.onnx").exists()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8503)
    ap.add_argument("--model", type=Path, help="folder with model.onnx and its tokenizer files")
    args = ap.parse_args()

    if args.model and not has_onnx(args.model):
        ap.error(f"no model.onnx or model.int8.onnx in {args.model}")
    folders = [SERVER_DIR / "models", *sorted(OUTPUTS.glob("*onnx*"), reverse=True)]
    if args.model:
        folders = [args.model]
    model_dir = next((f.resolve() for f in folders if has_onnx(f)), None)

    # Settings are read when app.main is imported
    os.chdir(SERVER_DIR)
    sys.path.insert(0, str(SERVER_DIR))
    os.environ.update(CLIENT_API_KEYS="", OCR_LAZY="false")
    if model_dir:
        os.environ["MODEL_DIR"] = str(model_dir)
    elif BASELINE.exists():
        os.environ["BASELINE_PATH"] = str(BASELINE)
    from app.main import app

    app.add_api_route("/", lambda: HTMLResponse(PAGE), include_in_schema=False)
    print(f"http://127.0.0.1:{args.port}")
    uvicorn.run(app, host="127.0.0.1", port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
