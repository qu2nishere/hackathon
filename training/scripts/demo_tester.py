"""Lightweight local web tester for Person B's scam detection models.

Zero extra dependencies (uses Python stdlib http.server).
Runs strictly on CPU so it never competes with an active GPU training job.
Does NOT log message contents.

Usage:
    python training/scripts/demo_tester.py --port 8501
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import Any

import joblib
import numpy as np

SCRIPTS_DIR = Path(__file__).resolve().parent
TRAINING_DIR = SCRIPTS_DIR.parent
OUTPUTS_DIR = TRAINING_DIR / "outputs"

if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from clean import APPENDIX_A_MESSAGES
from preprocess import PREPROCESS_VERSION, preprocess

W_TEXT = 0.85
T_SUSPICIOUS = 0.40
T_DANGEROUS = 0.75


class ModelRegistry:
    """Lazy-load available models on CPU only."""

    def __init__(self) -> None:
        self._cache: dict[str, Any] = {}

    def list_available(self) -> list[dict[str, str]]:
        models: list[dict[str, str]] = []
        # Soft Ensemble v5 (label-smoothed viSoBERT v5 [T=1.0] + baseline_v5) at top
        b5 = OUTPUTS_DIR / "baseline_v5" / "baseline.joblib"
        v5_dir = OUTPUTS_DIR / "visobert_v5_onnx"
        if b5.exists() and (v5_dir / "model.onnx").exists():
            models.append(
                {
                    "id": "ensemble_v5_int8",
                    "label": "ENSEMBLE v5 INT8 (0.50*viSoBERT_v5 + 0.50*baseline_v5)",
                    "type": "ensemble",
                    "onnx_dir": str(v5_dir),
                    "onnx_file": str(v5_dir / "model.onnx"),
                    "baseline_path": str(b5),
                    "temperature": "1.0",
                    "weight_viso": "0.50",
                }
            )
        if b5.exists() and (v5_dir / "model_fp32.onnx").exists():
            models.append(
                {
                    "id": "ensemble_v5_fp32",
                    "label": "ENSEMBLE v5 FP32 (0.50*viSoBERT_v5 + 0.50*baseline_v5)",
                    "type": "ensemble",
                    "onnx_dir": str(v5_dir),
                    "onnx_file": str(v5_dir / "model_fp32.onnx"),
                    "baseline_path": str(b5),
                    "temperature": "1.0",
                    "weight_viso": "0.50",
                }
            )

        # Soft Ensemble v4 (viSoBERT v4 calibrated T=3.0 + baseline_v4)
        b4 = OUTPUTS_DIR / "baseline_v4" / "baseline.joblib"
        v4_dir = OUTPUTS_DIR / "visobert_v4_onnx"
        if b4.exists() and (v4_dir / "model.onnx").exists():
            models.append(
                {
                    "id": "ensemble_v4_int8",
                    "label": "ENSEMBLE v4 INT8 (0.50*viSoBERT[T=3] + 0.50*baseline_v4)",
                    "type": "ensemble",
                    "onnx_dir": str(v4_dir),
                    "onnx_file": str(v4_dir / "model.onnx"),
                    "baseline_path": str(b4),
                    "temperature": "3.0",
                    "weight_viso": "0.50",
                }
            )
        if b4.exists() and (v4_dir / "model_fp32.onnx").exists():
            models.append(
                {
                    "id": "ensemble_v4_fp32",
                    "label": "ENSEMBLE v4 FP32 (0.50*viSoBERT[T=3] + 0.50*baseline_v4)",
                    "type": "ensemble",
                    "onnx_dir": str(v4_dir),
                    "onnx_file": str(v4_dir / "model_fp32.onnx"),
                    "baseline_path": str(b4),
                    "temperature": "3.0",
                    "weight_viso": "0.50",
                }
            )

        # Auto-discover all baseline.joblib models (newest version first)
        for p in sorted(OUTPUTS_DIR.glob("*/baseline.joblib"), reverse=True):
            name = p.parent.name
            models.append({"id": name, "label": f"{name} (TF-IDF + LogReg)", "type": "joblib", "path": str(p)})

        # Check ONNX exports (expose both FP32 and INT8 if present)
        for onnx_dir in sorted(OUTPUTS_DIR.glob("*onnx*"), reverse=True):
            fp32_file = onnx_dir / "model_fp32.onnx"
            if fp32_file.exists():
                models.append(
                    {
                        "id": f"{onnx_dir.name}_fp32",
                        "label": f"{onnx_dir.name} (ONNX FP32 CPU)",
                        "type": "onnx",
                        "path": str(onnx_dir),
                        "onnx_file": str(fp32_file),
                    }
                )
            int8_file = onnx_dir / "model.int8.onnx"
            if not int8_file.exists():
                int8_file = onnx_dir / "model.onnx"
            if int8_file.exists():
                models.append(
                    {
                        "id": onnx_dir.name,
                        "label": f"{onnx_dir.name} (ONNX INT8 CPU)",
                        "type": "onnx",
                        "path": str(onnx_dir),
                        "onnx_file": str(int8_file),
                    }
                )

        # Check PyTorch best_model if finished
        for best_dir in sorted(OUTPUTS_DIR.glob("*/best_model"), reverse=True):
            if (best_dir / "config.json").exists():
                model_id = f"{best_dir.parent.name}_pt"
                models.append(
                    {"id": model_id, "label": f"{best_dir.parent.name} (PyTorch CPU)", "type": "pt", "path": str(best_dir)}
                )
        return models

    def predict(self, model_id: str, cleaned_text: str) -> tuple[float, float, dict[str, float] | None]:
        """Return (scam_probability, latency_ms, optional breakdown)."""
        avail = {m["id"]: m for m in self.list_available()}
        if model_id not in avail:
            raise KeyError(f"Model not found: {model_id}")
        info = avail[model_id]

        if model_id not in self._cache:
            if info["type"] == "ensemble":
                import onnxruntime as ort
                from transformers import AutoTokenizer

                mdir = Path(info["onnx_dir"])
                try:
                    tok = AutoTokenizer.from_pretrained(mdir)
                except AttributeError:
                    tok = AutoTokenizer.from_pretrained("uitnlp/visobert", local_files_only=True)
                sess = ort.InferenceSession(str(info["onnx_file"]), providers=["CPUExecutionProvider"])
                in_names = {i.name for i in sess.get_inputs()}
                pipe = joblib.load(info["baseline_path"])
                self._cache[model_id] = (
                    "ensemble",
                    (tok, sess, in_names, pipe, float(info["temperature"]), float(info["weight_viso"])),
                )
            elif info["type"] == "joblib":
                self._cache[model_id] = ("joblib", joblib.load(info["path"]))
            elif info["type"] == "onnx":
                import onnxruntime as ort
                from transformers import AutoTokenizer

                mdir = Path(info["path"])
                onnx_file = Path(info["onnx_file"]) if "onnx_file" in info else (mdir / "model.onnx")
                try:
                    tok = AutoTokenizer.from_pretrained(mdir)
                except AttributeError:
                    tok = AutoTokenizer.from_pretrained("uitnlp/visobert", local_files_only=True)
                sess = ort.InferenceSession(str(onnx_file), providers=["CPUExecutionProvider"])
                in_names = {i.name for i in sess.get_inputs()}
                self._cache[model_id] = ("onnx", (tok, sess, in_names))
            elif info["type"] == "pt":
                import torch
                from transformers import AutoModelForSequenceClassification, AutoTokenizer

                mdir = Path(info["path"])
                try:
                    tok = AutoTokenizer.from_pretrained(mdir)
                except AttributeError:
                    tok = AutoTokenizer.from_pretrained("uitnlp/visobert", local_files_only=True)
                mdl = AutoModelForSequenceClassification.from_pretrained(mdir).eval().to("cpu")
                self._cache[model_id] = ("pt", (tok, mdl))

        kind, obj = self._cache[model_id]
        t0 = time.perf_counter()
        breakdown: dict[str, float] | None = None

        if kind == "ensemble":
            tok, sess, in_names, pipe, temp, w_viso = obj
            enc = tok(cleaned_text, truncation=True, max_length=256, return_tensors="np")
            feeds = {k: v.astype(np.int64) for k, v in enc.items() if k in in_names}
            logits = sess.run(None, feeds)[0][0]
            e_raw = np.exp(logits - np.max(logits))
            p_raw = float((e_raw / e_raw.sum())[1])
            scaled = logits / temp
            e_cal = np.exp(scaled - np.max(scaled))
            p_viso = float((e_cal / e_cal.sum())[1])
            p_base = float(pipe.predict_proba([cleaned_text])[0][1])
            prob = w_viso * p_viso + (1.0 - w_viso) * p_base
            breakdown = {
                "p_viso_raw": round(p_raw, 4),
                "p_viso_cal": round(p_viso, 4),
                "p_baseline": round(p_base, 4),
                "temperature": temp,
                "weight_viso": w_viso,
            }
        elif kind == "joblib":
            prob = float(obj.predict_proba([cleaned_text])[0][1])
        elif kind == "onnx":
            tok, sess, in_names = obj
            enc = tok(cleaned_text, truncation=True, max_length=256, return_tensors="np")
            feeds = {k: v.astype(np.int64) for k, v in enc.items() if k in in_names}
            logits = sess.run(None, feeds)[0][0]
            e = np.exp(logits - np.max(logits))
            prob = float((e / e.sum())[1])
        else:
            import torch

            tok, mdl = obj
            enc = tok(cleaned_text, truncation=True, max_length=256, return_tensors="pt")
            with torch.no_grad():
                logits = mdl(**enc).logits[0].numpy()
            e = np.exp(logits - np.max(logits))
            prob = float((e / e.sum())[1])

        latency_ms = (time.perf_counter() - t0) * 1000.0
        return prob, latency_ms, breakdown


REGISTRY = ModelRegistry()

HTML_PAGE = """<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>ScamShield — Kiểm thử Model Local</title>
<style>
  :root {
    --paper: #f7f4ec;
    --ink: #1e1d1a;
    --muted: #5f5b52;
    --line: #cfc7b4;
    --safe: #22543d;
    --susp: #8a5300;
    --dang: #9b1c1c;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 28px 18px 48px;
    background: var(--paper);
    color: var(--ink);
    font-family: 'Palatino Linotype', 'Book Antiqua', Georgia, serif;
    line-height: 1.65;
    letter-spacing: 0.01em;
  }
  .wrap {
    max-width: 780px;
    margin: 0 auto;
    border: 1px solid var(--line);
    background: #fcfaf4;
    padding: 28px 30px;
  }
  h1 {
    margin: 0 0 6px;
    font-size: 1.45rem;
    font-weight: 700;
    border-bottom: 2px solid var(--ink);
    padding-bottom: 8px;
  }
  .meta {
    font-family: 'Courier New', monospace;
    font-size: 0.84rem;
    color: var(--muted);
    margin-bottom: 20px;
  }
  label {
    display: block;
    font-weight: 700;
    margin: 14px 0 6px;
  }
  select, textarea {
    width: 100%;
    padding: 10px 12px;
    border: 1px solid var(--ink);
    background: #fffdf8;
    color: var(--ink);
    font-family: 'Courier New', monospace;
    font-size: 0.95rem;
  }
  textarea { min-height: 110px; resize: vertical; line-height: 1.5; }
  .row {
    display: flex;
    gap: 10px;
    margin-top: 12px;
    flex-wrap: wrap;
    align-items: center;
  }
  button {
    padding: 9px 18px;
    border: 1px solid var(--ink);
    background: var(--ink);
    color: #fcfaf4;
    font-family: 'Courier New', monospace;
    font-size: 0.92rem;
    cursor: pointer;
  }
  button.secondary {
    background: transparent;
    color: var(--ink);
  }
  button:disabled { opacity: 0.5; cursor: wait; }
  .samples {
    margin-top: 18px;
    padding-top: 12px;
    border-top: 1px dashed var(--line);
  }
  .sample-list {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 8px;
  }
  .sample-btn {
    padding: 5px 10px;
    font-size: 0.8rem;
    background: #f2ede0;
    color: var(--ink);
    border: 1px solid var(--line);
  }
  .result {
    margin-top: 22px;
    padding: 16px 18px;
    border: 1px solid var(--ink);
    background: #fffdf8;
    display: none;
  }
  .verdict {
    font-family: 'Courier New', monospace;
    font-size: 1.15rem;
    font-weight: 700;
    margin-bottom: 10px;
  }
  .verdict.safe { color: var(--safe); }
  .verdict.suspicious { color: var(--susp); }
  .verdict.dangerous { color: var(--dang); }
  .kv {
    font-family: 'Courier New', monospace;
    font-size: 0.9rem;
    margin: 4px 0;
  }
  .clean-box {
    margin-top: 10px;
    padding: 10px;
    background: #f2ede0;
    border-left: 3px solid var(--ink);
    font-family: 'Courier New', monospace;
    font-size: 0.86rem;
    word-break: break-word;
  }
</style>
</head>
<body>
<div class="wrap">
  <h1>ScamShield — Bảng kiểm thử câu trực tiếp</h1>
  <div class="meta">PREPROCESS_VERSION = __PP_VER__ · Chạy CPU local (không dùng GPU) · Không lưu log tin nhắn</div>

  <label for="modelSelect">Chọn model kiểm thử</label>
  <select id="modelSelect"></select>

  <label for="msgInput">Nhập nội dung tin nhắn cần kiểm tra</label>
  <textarea id="msgInput" placeholder="Dán hoặc gõ một câu tin nhắn tiếng Việt tại đây..."></textarea>

  <div class="row">
    <button id="btnCheck" onclick="checkMessage()">Kiểm tra ngay</button>
    <button class="secondary" onclick="refreshModels()">Làm mới danh sách model</button>
  </div>

  <div id="resultBox" class="result">
    <div id="verdict" class="verdict"></div>
    <div id="metrics"></div>
    <div id="cleanOut" class="clean-box"></div>
  </div>

  <div class="samples">
    <strong>Thử nhanh 10 tin mẫu (Phụ lục A):</strong>
    <div id="sampleList" class="sample-list"></div>
  </div>
</div>

<script>
const SAMPLES = __SAMPLES_JSON__;

function renderSamples() {
  const box = document.getElementById('sampleList');
  box.innerHTML = '';
  SAMPLES.forEach((txt, i) => {
    const b = document.createElement('button');
    b.className = 'sample-btn';
    b.textContent = '#' + (i + 1) + ' ' + txt.slice(0, 26) + '…';
    b.onclick = () => {
      document.getElementById('msgInput').value = txt;
      checkMessage();
    };
    box.appendChild(b);
  });
}

async function refreshModels() {
  const res = await fetch('/api/models');
  const data = await res.json();
  const sel = document.getElementById('modelSelect');
  const prev = sel.value;
  sel.innerHTML = '';
  data.models.forEach(m => {
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = m.label;
    sel.appendChild(opt);
  });
  if (prev && [...sel.options].some(o => o.value === prev)) sel.value = prev;
}

async function checkMessage() {
  const text = document.getElementById('msgInput').value.trim();
  const modelId = document.getElementById('modelSelect').value;
  if (!text || !modelId) return;
  const btn = document.getElementById('btnCheck');
  btn.disabled = true;
  try {
    const res = await fetch('/api/predict', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({ text, model_id: modelId })
    });
    const d = await res.json();
    const box = document.getElementById('resultBox');
    box.style.display = 'block';
    const v = document.getElementById('verdict');
    v.className = 'verdict ' + d.risk_level;
    const labels = { safe: 'AN TOÀN (safe)', suspicious: 'ĐÁNG NGỜ (suspicious)', dangerous: 'NGUY HIỂM (dangerous)' };
    v.textContent = labels[d.risk_level] || d.risk_level;

    document.getElementById('metrics').innerHTML = '';
    const lines = [
      'Model           : ' + d.model_id,
      'p_scam (model)  : ' + (d.scam_probability * 100).toFixed(2) + '% (' + d.scam_probability.toFixed(4) + ')'
    ];
    if (d.breakdown) {
      lines.push(
        'Chi tiết        : viSoBERT(T=' + d.breakdown.temperature + ')=' + (d.breakdown.p_viso_cal * 100).toFixed(2) +
        '% [raw ' + (d.breakdown.p_viso_raw * 100).toFixed(2) + '%] | baseline_v4=' + (d.breakdown.p_baseline * 100).toFixed(2) + '%'
      );
    }
    lines.push(
      'risk_score (0.85*p_text): ' + d.risk_score.toFixed(3) + '  [safe < 0.40 | suspicious 0.40–0.74 | dangerous >= 0.75]',
      'Latency (CPU)   : ' + d.latency_ms.toFixed(2) + ' ms'
    );
    lines.forEach(line => {
      const div = document.createElement('div');
      div.className = 'kv';
      div.textContent = line;
      document.getElementById('metrics').appendChild(div);
    });

    document.getElementById('cleanOut').textContent = 'Sau preprocess: ' + d.cleaned_text;
  } finally {
    btn.disabled = false;
  }
}

renderSamples();
refreshModels();
</script>
</body>
</html>
"""


class DemoHandler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:
        # Suppress request logs to guarantee zero message/query leakage
        return

    def _send_json(self, payload: dict[str, Any], status: int = 200) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        if self.path == "/" or self.path.startswith("/?"):
            html = (
                HTML_PAGE.replace("__PP_VER__", str(PREPROCESS_VERSION))
                .replace("__SAMPLES_JSON__", json.dumps(APPENDIX_A_MESSAGES, ensure_ascii=False))
                .encode("utf-8")
            )
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(html)))
            self.end_headers()
            self.wfile.write(html)
        elif self.path == "/api/models":
            self._send_json({"models": REGISTRY.list_available()})
        else:
            self.send_error(404)

    def do_POST(self) -> None:
        if self.path != "/api/predict":
            self.send_error(404)
            return
        length = int(self.headers.get("Content-Length", "0"))
        body = json.loads(self.rfile.read(length).decode("utf-8"))
        text = str(body.get("text", ""))
        model_id = str(body.get("model_id", ""))
        cleaned = preprocess(text)
        prob, lat_ms, breakdown = REGISTRY.predict(model_id, cleaned)
        risk_score = round(min(1.0, W_TEXT * prob), 3)
        if risk_score >= T_DANGEROUS:
            level = "dangerous"
        elif risk_score >= T_SUSPICIOUS:
            level = "suspicious"
        else:
            level = "safe"

        self._send_json(
            {
                "model_id": model_id,
                "cleaned_text": cleaned,
                "scam_probability": round(prob, 5),
                "risk_score": risk_score,
                "risk_level": level,
                "latency_ms": round(lat_ms, 2),
                "breakdown": breakdown,
            }
        )


def main() -> int:
    parser = argparse.ArgumentParser(description="Run lightweight local web demo tester (CPU only).")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8501)
    args = parser.parse_args()

    avail = REGISTRY.list_available()
    print(f"ScamShield Local Tester running at: http://{args.host}:{args.port}")
    print("Available models:", [m["id"] for m in avail])
    print("Press Ctrl+C to stop.")
    server = HTTPServer((args.host, args.port), DemoHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
