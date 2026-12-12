"""AI-generated image detector: frozen CLIP image encoder + logistic-regression probe.

Steps (each cached, re-runnable):
  extract  -> CLIP features for every split / degradation mode (training/outputs/ai_image/feats)
  train    -> probe + threshold + evaluation report (report.md, report.json, head.json)
  export   -> single ONNX (CLIP vision + L2 norm + folded scaler/probe -> p_ai) into server/models

Usage:
  python training/scripts/train_ai_image.py all
  python training/scripts/train_ai_image.py train      # after features exist
"""

from __future__ import annotations

import argparse
import json
import random
import sys
import time
from pathlib import Path

import numpy as np
import torch
from _paths import DATA
from ai_image_common import (
    AI_IMAGES,
    AI_OUT,
    MANIFEST,
    META_PATH,
    ONNX_INT8_PATH,
    ONNX_PATH,
    chat_degrade,
    clip_preprocess,
    fixed_jpeg,
)
from PIL import Image
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, roc_auc_score, roc_curve
from sklearn.pipeline import Pipeline, make_pipeline
from sklearn.preprocessing import StandardScaler

ROBUST_QUALITIES = (95, 80, 65, 50)
TARGET_FPR = 0.02
LOCAL_CLIP = DATA / "raw" / "clip_openai" / "clip-vit-base-patch16"
C_GRID = (0.01, 0.03, 0.1, 0.3, 1.0, 3.0)


# ---------------------------------------------------------------- data
def load_manifest() -> list[dict]:
    with MANIFEST.open(encoding="utf-8") as f:
        return [json.loads(line) for line in f]


def rows_of(rows: list[dict], split: str) -> list[dict]:
    return [r for r in rows if r["split"] == split]


class ImageSet(torch.utils.data.Dataset):
    """mode: 'chat' (random chat_degrade, seeded per item), 'clean', or 'q<N>' (fixed JPEG quality)."""

    def __init__(self, rows: list[dict], mode: str, seed: int) -> None:
        self.rows, self.mode, self.seed = rows, mode, seed

    def __len__(self) -> int:
        return len(self.rows)

    def __getitem__(self, i: int) -> torch.Tensor:
        with Image.open(AI_IMAGES / self.rows[i]["path"]) as im:
            img = im.convert("RGB")
        if self.mode == "chat":
            img = chat_degrade(img, random.Random(self.seed * 1_000_003 + i))
        elif self.mode.startswith("q"):
            img = fixed_jpeg(img, int(self.mode[1:]))
        return torch.from_numpy(clip_preprocess(img))


# ---------------------------------------------------------------- features
def load_clip(name: str, device: str, eager: bool = False):
    from transformers import CLIPVisionModelWithProjection

    kw = {"attn_implementation": "eager"} if eager else {}
    return CLIPVisionModelWithProjection.from_pretrained(name, **kw).to(device).eval()


@torch.no_grad()
def clip_features(model, pixel_values: torch.Tensor) -> torch.Tensor:
    out = model.vision_model(pixel_values=pixel_values)
    f = model.visual_projection(out.pooler_output)
    return f / f.norm(dim=-1, keepdim=True)


def feat_path(backbone: str, split: str, mode: str, seed: int) -> Path:
    slug = Path(backbone).name
    return AI_OUT / "feats" / f"{slug}__{split}__{mode}__s{seed}.npy"


def extract(args, model, rows, split: str, mode: str, seed: int = 0) -> np.ndarray:
    path = feat_path(args.backbone, split, mode, seed)
    if path.exists():
        return np.load(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    dl = torch.utils.data.DataLoader(ImageSet(rows_of(rows, split), mode, seed), batch_size=args.batch,
                                     num_workers=args.workers, persistent_workers=args.workers > 0)
    dtype = torch.float16 if args.device == "cuda" else torch.float32
    feats, t0 = [], time.time()
    for x in dl:
        with torch.autocast(args.device, dtype=dtype, enabled=args.device == "cuda"):
            feats.append(clip_features(model, x.to(args.device)).float().cpu().numpy())
    arr = np.concatenate(feats)
    np.save(path, arr)
    print(f"  {split:5s} {mode:5s} s{seed}: {arr.shape} in {time.time() - t0:.0f}s", flush=True)
    return arr


FEATURE_JOBS = [("train", "chat", 0), ("train", "chat", 1), ("train", "clean", 0),
                ("val", "chat", 0), ("val", "clean", 0), ("test", "chat", 0), ("test", "clean", 0),
                *[("test", f"q{q}", 0) for q in ROBUST_QUALITIES]]


def cmd_extract(args) -> None:
    rows = load_manifest()
    todo = [j for j in FEATURE_JOBS if not feat_path(args.backbone, *j).exists()]
    if not todo:
        print("features cached")
        return
    model = load_clip(args.backbone, args.device)
    for split, mode, seed in todo:
        extract(args, model, rows, split, mode, seed)


# ---------------------------------------------------------------- train / eval
def fit_probe(xtr, ytr, xva, yva) -> tuple[Pipeline, float, float]:
    best = None
    for c in C_GRID:
        clf = make_pipeline(StandardScaler(), LogisticRegression(C=c, max_iter=5000, class_weight="balanced"))
        clf.fit(xtr, ytr)
        auc = roc_auc_score(yva, clf.predict_proba(xva)[:, 1])
        if best is None or auc > best[2]:
            best = (clf, c, auc)
    assert best is not None
    return best


def threshold_at_fpr(y, p, target: float = TARGET_FPR) -> float:
    fpr, _, thr = roc_curve(y, p)
    idx = max(0, int(np.searchsorted(fpr, target, side="right")) - 1)
    return float(min(1.0, thr[idx]))


def metrics(y, p, thr: float) -> dict:
    y, p = np.asarray(y), np.asarray(p)
    pred = p >= thr
    out = {"n": len(y), "tpr": float(pred[y == 1].mean()) if (y == 1).any() else None,
           "fpr": float(pred[y == 0].mean()) if (y == 0).any() else None,
           "acc": float((pred == (y == 1)).mean())}
    if len(set(y.tolist())) == 2:
        out["auc"] = float(roc_auc_score(y, p))
        out["ap"] = float(average_precision_score(y, p))
    return out


def cmd_train(args) -> None:
    rows = load_manifest()
    ys = {s: np.array([r["label"] for r in rows_of(rows, s)]) for s in ("train", "val", "test")}
    gens = {s: np.array([r["generator"] for r in rows_of(rows, s)]) for s in ("train", "val", "test")}
    F = {(s, m, sd): np.load(feat_path(args.backbone, s, m, sd)) for s, m, sd in FEATURE_JOBS}

    xtr = np.concatenate([F["train", "chat", 0], F["train", "chat", 1]])
    ytr = np.concatenate([ys["train"], ys["train"]])
    clf, c, val_auc = fit_probe(xtr, ytr, F["val", "chat", 0], ys["val"])
    thr = threshold_at_fpr(ys["val"], clf.predict_proba(F["val", "chat", 0])[:, 1])
    print(f"probe C={c} val AUC={val_auc:.4f} threshold@FPR{TARGET_FPR}={thr:.3f}")

    def p_of(model, key):
        return model.predict_proba(F[key])[:, 1]

    report: dict = {"backbone": args.backbone, "C": c, "threshold": thr, "target_fpr": TARGET_FPR,
                    "counts": {s: {"real": int((ys[s] == 0).sum()), "fake": int((ys[s] == 1).sum())}
                               for s in ys}}
    report["main"] = {m: metrics(ys["test"], p_of(clf, ("test", m, 0)), thr)
                      for m in ("chat", "clean", *[f"q{q}" for q in ROBUST_QUALITIES])}

    p_test = p_of(clf, ("test", "chat", 0))
    report["per_generator_tpr"] = {g: float((p_test[gens["test"] == g] >= thr).mean())
                                   for g in sorted(set(gens["test"])) if g != args.real_name}

    # Ablation: probe trained on clean (undegraded) images
    clf_clean, _, _ = fit_probe(F["train", "clean", 0], ys["train"], F["val", "clean", 0], ys["val"])
    thr_clean = threshold_at_fpr(ys["val"], clf_clean.predict_proba(F["val", "clean", 0])[:, 1])
    report["ablation_train_clean"] = {m: metrics(ys["test"], p_of(clf_clean, ("test", m, 0)), thr_clean)
                                      for m in ("clean", "chat")}

    # Leave-one-generator-out: train without generator g, test on real + g only
    logo = {}
    for g in report["per_generator_tpr"]:
        mtr = np.concatenate([gens["train"] != g] * 2)
        mva = gens["val"] != g
        m_clf, _, _ = fit_probe(xtr[mtr], ytr[mtr], F["val", "chat", 0][mva], ys["val"][mva])
        m_thr = threshold_at_fpr(ys["val"][mva], m_clf.predict_proba(F["val", "chat", 0][mva])[:, 1])
        mte = (gens["test"] == g) | (ys["test"] == 0)
        logo[g] = metrics(ys["test"][mte], m_clf.predict_proba(F["test", "chat", 0][mte])[:, 1], m_thr)
        print(f"  LOGO {g:12s} AUC={logo[g]['auc']:.4f} TPR={logo[g]['tpr']:.3f}")
    report["leave_one_generator_out"] = logo

    AI_OUT.mkdir(parents=True, exist_ok=True)
    (AI_OUT / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    (AI_OUT / "report.md").write_text(render_report(report), encoding="utf-8")
    scaler, lr = clf.named_steps["standardscaler"], clf.named_steps["logisticregression"]
    head = {"backbone": args.backbone, "threshold": thr, "C": c,
            "mean": scaler.mean_.tolist(), "scale": scaler.scale_.tolist(),
            "coef": lr.coef_[0].tolist(), "intercept": float(lr.intercept_[0])}
    (AI_OUT / "head.json").write_text(json.dumps(head), encoding="utf-8")
    print(render_report(report))


def _fmt(v) -> str:
    return "-" if v is None else f"{v:.3f}"


def render_report(r: dict) -> str:
    lines = [f"# AI image detector — {r['backbone']}", "",
             f"Probe C={r['C']}, threshold={r['threshold']:.3f} (chosen for FPR≤{r['target_fpr']:.0%} on val)", "",
             "Counts: " + ", ".join(f"{s}: {v['real']} real / {v['fake']} fake" for s, v in r["counts"].items()), "",
             "## Test set (probe trained on chat-degraded images)", "",
             "| Test condition | AUC | TPR | FPR | Acc |", "|---|---|---|---|---|"]
    for m, v in r["main"].items():
        lines.append(f"| {m} | {_fmt(v.get('auc'))} | {_fmt(v['tpr'])} | {_fmt(v['fpr'])} | {_fmt(v['acc'])} |")
    lines += ["", "## Ablation: probe trained on clean images", "",
              "| Test condition | AUC | TPR | FPR |", "|---|---|---|---|"]
    for m, v in r["ablation_train_clean"].items():
        lines.append(f"| {m} | {_fmt(v.get('auc'))} | {_fmt(v['tpr'])} | {_fmt(v['fpr'])} |")
    lines += ["", "## Per-generator TPR (test, chat)", "", "| Generator | TPR |", "|---|---|"]
    lines += [f"| {g} | {_fmt(v)} |" for g, v in r["per_generator_tpr"].items()]
    lines += ["", "## Leave-one-generator-out (unseen generator)", "",
              "| Held-out generator | AUC | TPR | FPR |", "|---|---|---|---|"]
    for g, v in r["leave_one_generator_out"].items():
        lines.append(f"| {g} | {_fmt(v.get('auc'))} | {_fmt(v['tpr'])} | {_fmt(v['fpr'])} |")
    return "\n".join(lines) + "\n"


# ---------------------------------------------------------------- export
class AiImageDetector(torch.nn.Module):
    """pixel_values (B,3,224,224) -> p_ai (B,). Scaler + probe folded into one Linear."""

    def __init__(self, clip, head: dict) -> None:
        super().__init__()
        self.vision, self.proj = clip.vision_model, clip.visual_projection
        coef, scale = np.array(head["coef"]), np.array(head["scale"])
        w = coef / scale
        b = head["intercept"] - float(np.dot(w, head["mean"]))
        self.linear = torch.nn.Linear(len(w), 1)
        with torch.no_grad():
            self.linear.weight.copy_(torch.tensor(w, dtype=torch.float32)[None])
            self.linear.bias.fill_(b)

    def forward(self, pixel_values: torch.Tensor) -> torch.Tensor:
        f = self.proj(self.vision(pixel_values=pixel_values).pooler_output)
        f = f / f.norm(dim=-1, keepdim=True)
        return torch.sigmoid(self.linear(f)).squeeze(-1)


def cmd_export(args) -> None:
    import onnxruntime as ort
    from onnxruntime.quantization import QuantType, quantize_dynamic

    head = json.loads((AI_OUT / "head.json").read_text(encoding="utf-8"))
    det = AiImageDetector(load_clip(head["backbone"], "cpu", eager=True), head).eval()
    ONNX_PATH.parent.mkdir(parents=True, exist_ok=True)
    torch.onnx.export(det, (torch.randn(1, 3, 224, 224),), str(ONNX_PATH), input_names=["pixel_values"],
                      output_names=["p_ai"], dynamic_axes={"pixel_values": {0: "batch"}},
                      opset_version=17, dynamo=False)
    quantize_dynamic(str(ONNX_PATH), str(ONNX_INT8_PATH), weight_type=QuantType.QInt8)

    rows = rows_of(load_manifest(), "test")
    rng = random.Random(0)
    sample = rng.sample(rows, min(args.export_eval_n, len(rows)))
    xs = np.stack([clip_preprocess(_degraded(r, i)) for i, r in enumerate(sample)])
    y = np.array([r["label"] for r in sample])
    with torch.no_grad():
        p_torch = det(torch.from_numpy(xs)).numpy()
    result = {"n": len(sample)}
    for tag, path in (("fp32", ONNX_PATH), ("int8", ONNX_INT8_PATH)):
        sess = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
        p = np.concatenate([sess.run(None, {"pixel_values": xs[i:i + 16]})[0] for i in range(0, len(xs), 16)])
        t0 = time.time()
        for i in range(20):
            sess.run(None, {"pixel_values": xs[i:i + 1]})
        result[tag] = {"auc": float(roc_auc_score(y, p)), "max_abs_diff_vs_torch": float(np.abs(p - p_torch).max()),
                       "cpu_ms_per_image": (time.time() - t0) / 20 * 1000,
                       "size_mb": path.stat().st_size / 1e6}
    result["torch_auc"] = float(roc_auc_score(y, p_torch))
    meta = {"backbone": head["backbone"], "threshold": head["threshold"], "input": "pixel_values",
            "output": "p_ai", "preprocess": "clip_preprocess (training/scripts/ai_image_common.py)",
            "export_check": result}
    META_PATH.write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print(json.dumps(result, indent=2))


def _degraded(row: dict, i: int) -> Image.Image:
    with Image.open(AI_IMAGES / row["path"]) as im:
        return chat_degrade(im.convert("RGB"), random.Random(7_000_003 + i))


# ---------------------------------------------------------------- cli
def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")  # Windows console defaults to cp1252
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["extract", "train", "export", "all"])
    ap.add_argument("--backbone", default=str(LOCAL_CLIP) if LOCAL_CLIP.exists() else "openai/clip-vit-base-patch16",
                    help="HF hub id or local dir (see convert_openai_clip.py)")
    ap.add_argument("--batch", type=int, default=64)
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--real-name", default="Real")
    ap.add_argument("--export-eval-n", type=int, default=300)
    args = ap.parse_args()
    args.device = "cuda" if torch.cuda.is_available() else "cpu"
    torch.manual_seed(0)
    if args.cmd in ("extract", "all"):
        cmd_extract(args)
    if args.cmd in ("train", "all"):
        cmd_train(args)
    if args.cmd in ("export", "all"):
        cmd_export(args)


if __name__ == "__main__":
    main()
