"""Export a fine-tuned PyTorch sequence classifier to ONNX + INT8 dynamic quantization,
and verify probability parity (< 0.02 max abs diff) against PyTorch (document.md section 9.9).
"""

from __future__ import annotations

import argparse
import inspect
import json
import os
import shutil
import time
from pathlib import Path

os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
os.environ.setdefault("USE_TF", "0")
os.environ.setdefault("USE_TORCH", "1")

import numpy as np
import onnxruntime as ort
import pandas as pd
import torch
from onnxruntime.quantization import QuantType, quantize_dynamic
from onnxruntime.quantization.shape_inference import quant_pre_process
from transformers import AutoModelForSequenceClassification, AutoTokenizer

from preprocess import PREPROCESS_VERSION, preprocess
from train_visobert import _SimpleWordTokenizer


class _LogitsOnlyWrapper(torch.nn.Module):
    def __init__(self, model: torch.nn.Module) -> None:
        super().__init__()
        self.model = model

    def forward(self, input_ids: torch.Tensor, attention_mask: torch.Tensor) -> torch.Tensor:
        # Bypass transformers 5.x masking_utils dynamic Python branches for clean ONNX tracing
        if hasattr(self.model, "roberta") and hasattr(self.model, "classifier"):
            embedding_output = self.model.roberta.embeddings(input_ids=input_ids)
            extended_mask = (1.0 - attention_mask[:, None, None, :].to(embedding_output.dtype)) * (-10000.0)
            encoder_outputs = self.model.roberta.encoder(
                embedding_output, attention_mask=extended_mask
            )
            sequence_output = encoder_outputs[0]
            return self.model.classifier(sequence_output)
        return self.model(input_ids=input_ids, attention_mask=attention_mask).logits


def _softmax_scam_prob(logits: np.ndarray) -> np.ndarray:
    shifted = logits - np.max(logits, axis=-1, keepdims=True)
    exps = np.exp(shifted)
    probs = exps / np.sum(exps, axis=-1, keepdims=True)
    return probs[:, 1]


def _load_tokenizer(model_dir: Path):
    offline_tok = model_dir / "offline_tokenizer.json"
    if offline_tok.exists():
        cfg = json.loads(offline_tok.read_text(encoding="utf-8"))
        return _SimpleWordTokenizer(vocab_size=int(cfg["vocab_size"]))
    return AutoTokenizer.from_pretrained(model_dir)


def export_and_verify(
    model_dir: Path,
    out_dir: Path,
    val_csv: Path,
    max_length: int = 256,
    max_verify_samples: int = 100,
    max_diff_limit: float = 0.02,
) -> dict[str, object]:
    out_dir.mkdir(parents=True, exist_ok=True)
    tokenizer = _load_tokenizer(model_dir)
    try:
        model = AutoModelForSequenceClassification.from_pretrained(
            model_dir, attn_implementation="eager"
        )
    except TypeError:
        model = AutoModelForSequenceClassification.from_pretrained(model_dir)
    model.eval()
    model.to("cpu")

    wrapper = _LogitsOnlyWrapper(model)
    wrapper.eval()
    # Note: XLM-RoBERTa/viSoBERT uses pad_token_id=1, so dummy_ids must NOT be all ones.
    # Include both non-padded and padded rows so dynamic masking traces cleanly.
    dummy_ids = torch.tensor(
        [
            [0, 5, 6, 7, 8, 9, 10, 2],
            [0, 5, 6, 7, 2, 1, 1, 1],
        ],
        dtype=torch.long,
    )
    dummy_mask = torch.tensor(
        [
            [1, 1, 1, 1, 1, 1, 1, 1],
            [1, 1, 1, 1, 1, 0, 0, 0],
        ],
        dtype=torch.long,
    )

    fp32_path = out_dir / "model_fp32.onnx"
    prep_path = out_dir / "model_prep.onnx"
    int8_path = out_dir / "model.onnx"

    export_kwargs: dict[str, object] = {
        "input_names": ["input_ids", "attention_mask"],
        "output_names": ["logits"],
        "dynamic_axes": {
            "input_ids": {0: "batch_size", 1: "seq_len"},
            "attention_mask": {0: "batch_size", 1: "seq_len"},
            "logits": {0: "batch_size"},
        },
        "opset_version": 17,
        "do_constant_folding": True,
    }
    if "dynamo" in inspect.signature(torch.onnx.export).parameters:
        export_kwargs["dynamo"] = False

    torch.onnx.export(wrapper, (dummy_ids, dummy_mask), str(fp32_path), **export_kwargs)

    # Pre-process graph before quantization (recommended by ONNX Runtime)
    quant_input = fp32_path
    try:
        quant_pre_process(str(fp32_path), str(prep_path))
        quant_input = prep_path
    except Exception:
        quant_input = fp32_path

    # Quantize encoder MatMul per-channel with QUInt8 (keep small classifier Gemm in FP32 for accuracy)
    quantize_dynamic(
        model_input=str(quant_input),
        model_output=str(int8_path),
        op_types_to_quantize=["MatMul"],
        per_channel=True,
        weight_type=QuantType.QUInt8,
    )
    if prep_path.exists():
        prep_path.unlink()

    # Copy tokenizer / config / metadata files for HF Hub & Server
    for fname in [
        "config.json",
        "labels.json",
        "preprocess_version.txt",
        "tokenizer.json",
        "tokenizer_config.json",
        "sentencepiece.bpe.model",
        "special_tokens_map.json",
        "vocab.txt",
        "offline_tokenizer.json",
    ]:
        src = model_dir / fname
        if src.exists():
            shutil.copy2(src, out_dir / fname)

    if not (out_dir / "preprocess_version.txt").exists():
        (out_dir / "preprocess_version.txt").write_text(PREPROCESS_VERSION + "\n", encoding="utf-8")
    if not (out_dir / "labels.json").exists():
        (out_dir / "labels.json").write_text(json.dumps({"0": "normal", "1": "scam"}, indent=2), encoding="utf-8")
    # Metadata files expected by server/app/services/text_classifier.py
    (out_dir / "preprocess_config.json").write_text(
        json.dumps({"segment": False, "preprocess_version": PREPROCESS_VERSION}, indent=2),
        encoding="utf-8",
    )
    (out_dir / "model_version.txt").write_text("visobert-scam-v1.0-int8\n", encoding="utf-8")

    # Verify parity on up to 100 samples from val.csv
    val_df = pd.read_csv(val_csv, dtype=str, keep_default_na=False)
    sample_texts = [preprocess(t) for t in val_df["text"].tolist()[:max_verify_samples]]

    session_fp32 = ort.InferenceSession(str(fp32_path), providers=["CPUExecutionProvider"])
    session = ort.InferenceSession(str(int8_path), providers=["CPUExecutionProvider"])

    pt_probs = []
    fp32_probs = []
    ort_probs = []
    latencies_ms = []

    model.eval()
    with torch.no_grad():
        for text in sample_texts:
            enc = tokenizer(
                [text],
                truncation=True,
                max_length=max_length,
                padding=True,
                return_tensors="pt",
            )
            pt_logits = model(
                input_ids=enc["input_ids"], attention_mask=enc["attention_mask"]
            ).logits.numpy()
            pt_probs.append(float(_softmax_scam_prob(pt_logits)[0]))

            ort_inputs = {
                "input_ids": enc["input_ids"].numpy().astype(np.int64),
                "attention_mask": enc["attention_mask"].numpy().astype(np.int64),
            }
            fp32_logits = session_fp32.run(["logits"], ort_inputs)[0]
            fp32_probs.append(float(_softmax_scam_prob(fp32_logits)[0]))

            t0 = time.perf_counter()
            ort_logits = session.run(["logits"], ort_inputs)[0]
            latencies_ms.append((time.perf_counter() - t0) * 1000.0)
            ort_probs.append(float(_softmax_scam_prob(ort_logits)[0]))

    fp32_diffs = np.abs(np.array(pt_probs) - np.array(fp32_probs))
    diffs = np.abs(np.array(pt_probs) - np.array(ort_probs))
    fp32_max_diff = float(fp32_diffs.max()) if len(fp32_diffs) else 0.0
    max_diff = float(diffs.max()) if len(diffs) else 0.0
    mean_diff = float(diffs.mean()) if len(diffs) else 0.0
    passed = max_diff < max_diff_limit

    summary = {
        "onnxruntime_version": ort.__version__,
        "verified_samples": len(sample_texts),
        "fp32_max_abs_prob_diff": round(fp32_max_diff, 6),
        "max_abs_prob_diff": round(max_diff, 6),
        "mean_abs_prob_diff": round(mean_diff, 6),
        "limit": max_diff_limit,
        "parity_passed": passed,
        "avg_cpu_latency_ms": round(float(np.mean(latencies_ms)), 3) if latencies_ms else 0.0,
        "p95_cpu_latency_ms": round(float(np.percentile(latencies_ms, 95)), 3) if latencies_ms else 0.0,
        "fp32_size_mb": round(fp32_path.stat().st_size / (1024 * 1024), 2),
        "int8_size_mb": round(int8_path.stat().st_size / (1024 * 1024), 2),
    }

    (out_dir / "onnx_verify.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return summary


def main() -> int:
    parser = argparse.ArgumentParser(description="Export PyTorch model to ONNX INT8 and verify parity.")
    parser.add_argument("--model-dir", required=True, help="Path to saved HF checkpoint (best_model).")
    parser.add_argument("--val", required=True, help="Path to val.csv for parity verification.")
    parser.add_argument("--out-dir", required=True, help="Output directory for ONNX artifacts.")
    parser.add_argument("--max-length", type=int, default=256)
    parser.add_argument("--max-verify-samples", type=int, default=100)
    parser.add_argument("--max-diff", type=float, default=0.02)
    args = parser.parse_args()

    summary = export_and_verify(
        model_dir=Path(args.model_dir),
        out_dir=Path(args.out_dir),
        val_csv=Path(args.val),
        max_length=args.max_length,
        max_verify_samples=args.max_verify_samples,
        max_diff_limit=args.max_diff,
    )

    print("=== ONNX EXPORT & VERIFICATION ===")
    for k, v in summary.items():
        print(f"  {k}: {v}")

    if not summary["parity_passed"]:
        print(
            "[WARN] ONNX INT8 drift exceeded limit! Consider using model_fp32.onnx or baseline.",
        )
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
