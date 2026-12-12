"""Checkpoint → ONNX → INT8 → kiểm tra sai lệch → (tuỳ chọn) đẩy lên Hugging Face Hub.
Ví dụ: python training/scripts/export_onnx.py --src training/outputs/phobert/best \
         --version phobert-scam-v1.0-int8 --push <org>/phobert-scam-vi"""
import argparse
import json
import shutil
from pathlib import Path

import numpy as np
import pandas as pd
import torch
from _paths import DATA, OUTPUTS
from onnxruntime.quantization import QuantType, quantize_dynamic
from optimum.onnxruntime import ORTModelForSequenceClassification
from transformers import AutoModelForSequenceClassification, AutoTokenizer

from app.services.preprocess import clean_text


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--src", required=True)
    p.add_argument("--out", default=str(OUTPUTS / "onnx"))
    p.add_argument("--version", required=True)
    p.add_argument("--push", default="")
    p.add_argument("--max-len", type=int, default=256)
    args = p.parse_args()
    src, out = Path(args.src), Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    ORTModelForSequenceClassification.from_pretrained(src, export=True).save_pretrained(out)
    tok = AutoTokenizer.from_pretrained(src)
    tok.save_pretrained(out)
    quantize_dynamic(out / "model.onnx", out / "model.int8.onnx", weight_type=QuantType.QInt8)
    for name in ["labels.json", "preprocess_config.json", "metrics.json"]:
        if (src / name).exists():
            shutil.copy(src / name, out / name)
    (out / "model_version.txt").write_text(args.version)

    # Kiểm tra: xác suất INT8 lệch PyTorch < 0.02 trên 100 mẫu test
    segment = json.loads((out / "preprocess_config.json").read_text()).get("segment", False)
    texts = pd.read_csv(DATA / "processed" / "test.csv")["text"].astype(str).head(100)
    texts = [clean_text(t, segment=segment) for t in texts]
    pt = AutoModelForSequenceClassification.from_pretrained(src).eval()
    ort_model = ORTModelForSequenceClassification.from_pretrained(out, file_name="model.int8.onnx")
    enc = tok(texts, truncation=True, max_length=args.max_len, padding=True, return_tensors="pt")
    with torch.no_grad():
        p_pt = torch.softmax(pt(**enc).logits, -1)[:, 1].numpy()
    p_ort = torch.softmax(torch.tensor(ort_model(**enc).logits), -1)[:, 1].numpy()
    diff = float(np.abs(p_pt - p_ort).max())
    print(f"Sai lệch lớn nhất PyTorch vs INT8: {diff:.4f}")
    if diff >= 0.02:
        print("⚠ Sai lệch lớn — cân nhắc dùng model.onnx (không lượng tử hoá)")

    if args.push:
        from huggingface_hub import HfApi

        HfApi().create_repo(args.push, repo_type="model", exist_ok=True, private=True)
        HfApi().upload_folder(folder_path=out, repo_id=args.push, repo_type="model")
        print(f"Đã đẩy lên https://huggingface.co/{args.push}")


if __name__ == "__main__":
    main()
