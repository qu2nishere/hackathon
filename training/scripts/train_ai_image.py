"""AI-generated image detector: frozen CLIP image encoder + logistic-regression probe.

Steps (each cached, re-runnable):
  extract  -> CLIP features for every split / degradation mode (training/outputs/ai_image/feats)
  train    -> probe + threshold + evaluation report (report.md, report.json, head.json)
  modern   -> ChatGPT/Gemini vs real photos (report_modern.*, head.json)
  banner   -> ad banners on top of the photo sets (report_banner.*, head_combined.json)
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
    load_rgb,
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


# Hand-collected sets (training/data/<folder>/<category>_<nn>_<desc>.<ext>): modern generators + matching real photos.
# crop_bottom removes Gemini's visible sparkle watermark (~150 px from the bottom-right corner).
MODERN_SETS = {"modern_gpt": ("gpt", "ChatGPT", 0.0, 1), "modern_gemini": ("gemini", "Gemini", 0.12, 1),
               "modern_real": ("real", "RealVN", 0.0, 0)}
FAKE_SETS = ("modern_gpt", "modern_gemini")
# Ad banners (training/data/banner/<folder>/<category>_<nn>.<ext>), same layout as the photo sets.
BANNER_SETS = {"banner_gpt": ("banner/gpt", "ChatGPT banner", 0.0, 1),
               "banner_gemini": ("banner/gemini", "Gemini banner", 0.12, 1),
               "banner_real": ("banner/real", "Real banner", 0.0, 0)}
BANNER_FAKE = ("banner_gpt", "banner_gemini")
IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".webp"}


def read_crop_top(folder: Path) -> dict[str, float]:
    """Optional <folder>/_crop.tsv (file<TAB>fraction): crop the top of images carrying a caption/label overlay."""
    path = folder / "_crop.tsv"
    if not path.exists():
        return {}
    pairs = (line.split("\t") for line in path.read_text(encoding="utf-8").splitlines()[1:] if line.strip())
    return {name: float(frac) for name, frac in pairs}


def load_modern_rows(sets: dict | None = None) -> list[dict]:
    rows = []
    for split, (folder, gen, crop, label) in (sets or MODERN_SETS).items():
        seen: dict[str, int] = {}
        crop_top = read_crop_top(DATA / folder)
        for f in sorted((DATA / folder).glob("*")):
            if f.is_file() and f.suffix.lower() in IMAGE_SUFFIXES:
                cat = f.name.split("_")[0]
                seen[cat] = seen.get(cat, 0) + 1
                # half: alternate within each category -> 50/50 train/test split for real photos
                rows.append({"path": f"{folder}/{f.name}", "root": "data", "label": label, "generator": gen,
                             "category": cat, "split": split, "crop_bottom": crop,
                             "crop_top": crop_top.get(f.name, 0.0), "half": "a" if seen[cat] % 2 else "b"})
    return rows


def open_row(row: dict) -> Image.Image:
    base = DATA if row.get("root") == "data" else AI_IMAGES
    img = load_rgb(base / row["path"])
    crop, top = row.get("crop_bottom", 0.0), row.get("crop_top", 0.0)
    if crop or top:
        img = img.crop((0, round(img.height * top), img.width, round(img.height * (1 - crop))))
    return img


class ImageSet(torch.utils.data.Dataset):
    """mode: 'chat' (random chat_degrade, seeded per item), 'clean', or 'q<N>' (fixed JPEG quality)."""

    def __init__(self, rows: list[dict], mode: str, seed: int) -> None:
        self.rows, self.mode, self.seed = rows, mode, seed

    def __len__(self) -> int:
        return len(self.rows)

    def __getitem__(self, i: int) -> torch.Tensor:
        img = open_row(self.rows[i])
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
def fit_probe(xtr, ytr, xva, yva, sample_weight=None) -> tuple[Pipeline, float, float]:
    best = None
    for c in C_GRID:
        clf = make_pipeline(StandardScaler(), LogisticRegression(C=c, max_iter=5000, class_weight="balanced"))
        clf.fit(xtr, ytr, logisticregression__sample_weight=sample_weight)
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
    save_head(clf, thr, c, args.backbone, AI_OUT / "head_genimage.json")
    save_head(clf, thr, c, args.backbone, AI_OUT / "head.json")
    print(render_report(report))


def save_head(clf: Pipeline, thr: float, c: float, backbone: str, path: Path) -> None:
    scaler, lr = clf.named_steps["standardscaler"], clf.named_steps["logisticregression"]
    head = {"backbone": backbone, "threshold": thr, "C": c,
            "mean": scaler.mean_.tolist(), "scale": scaler.scale_.tolist(),
            "coef": lr.coef_[0].tolist(), "intercept": float(lr.intercept_[0])}
    path.write_text(json.dumps(head), encoding="utf-8")


MODERN_SEEDS = (0, 1, 2, 3)
MODERN_WEIGHT = 3.0  # few hand-collected images: upweight so they are not drowned by GenImage
CV_FOLDS = 5
TARGET_FPR_VN = 0.05  # false-positive budget on Vietnamese real photos for the deployed threshold


def cmd_modern(args) -> None:
    """Modern generators (ChatGPT/Gemini) vs matching real photos (RealVN).

    RealVN is split 50/50 per category (half a = train, half b = test) so false positives are measured on real
    photos with the same subjects as the AI images. Fake sets are evaluated cross-tool.
    """
    base, modern = load_manifest(), load_modern_rows()
    jobs = [(sp, "chat", sd) for sp in MODERN_SETS for sd in MODERN_SEEDS] + [(sp, "clean", 0) for sp in MODERN_SETS]
    todo = [j for j in jobs if not feat_path(args.backbone, *j).exists()]
    if todo:
        model = load_clip(args.backbone, args.device)
        for sp, mode, sd in todo:
            extract(args, model, modern, sp, mode, sd)
    ys = {s: np.array([r["label"] for r in rows_of(base, s)]) for s in ("train", "val", "test")}
    F = {(s, m, sd): np.load(feat_path(args.backbone, s, m, sd)) for s, m, sd in FEATURE_JOBS + jobs}
    xtr = np.concatenate([F["train", "chat", 0], F["train", "chat", 1]])
    ytr = np.concatenate([ys["train"], ys["train"]])
    xva, yva = F["val", "chat", 0], ys["val"]
    gen_real_test = F["test", "chat", 0][ys["test"] == 0]
    meta = {sp: rows_of(modern, sp) for sp in MODERN_SETS}
    cat = {sp: np.array([r["category"] for r in meta[sp]]) for sp in MODERN_SETS}
    half = np.array([r["half"] for r in meta["modern_real"]])
    real_train, real_test = half == "a", half == "b"

    n_rows = {sp: len(meta[sp]) for sp in MODERN_SETS}

    def fit_masks(masks: dict[str, np.ndarray]):
        """GenImage train + the selected rows of each hand-collected set (all augmentation seeds, upweighted)."""
        xs, yl, ws = [xtr], [ytr], [np.ones(len(ytr))]
        for sp, mask in masks.items():
            label = MODERN_SETS[sp][3]
            for sd in MODERN_SEEDS:
                x = F[sp, "chat", sd][mask]
                xs.append(x); yl.append(np.full(len(x), label)); ws.append(np.full(len(x), MODERN_WEIGHT))
        clf, c, _ = fit_probe(np.concatenate(xs), np.concatenate(yl), xva, yva, np.concatenate(ws))
        return clf, c, threshold_at_fpr(yva, clf.predict_proba(xva)[:, 1])

    def all_rows(sp: str) -> np.ndarray:
        return np.ones(n_rows[sp], dtype=bool)

    def evaluate(clf, thr, fake_sp: str) -> dict:
        def p(sp, mode="chat"):
            return clf.predict_proba(F[sp, mode, 0])[:, 1]
        p_fake, p_real = p(fake_sp), p("modern_real")[real_test]
        p_gen = clf.predict_proba(gen_real_test)[:, 1]
        y = np.r_[np.zeros(len(p_real)), np.ones(len(p_fake))]
        rc = cat["modern_real"][real_test]
        out = {
            "auc_vs_realvn": float(roc_auc_score(y, np.r_[p_real, p_fake])),
            "tpr_clean": float((p(fake_sp, "clean") >= thr).mean()),
            "fpr_genimage": float((p_gen >= thr).mean()),
            "tpr_by_cat": {c: f"{int((p_fake[cat[fake_sp] == c] >= thr).sum())}/{int((cat[fake_sp] == c).sum())}"
                           for c in sorted(set(cat[fake_sp]))},
            "fpr_by_cat": {c: f"{int((p_real[rc == c] >= thr).sum())}/{int((rc == c).sum())}" for c in sorted(set(rc))},
        }
        out.update(confusion(p_fake, p_real, thr))
        return out

    rep: dict = {"n_realvn": {"train": int(real_train.sum()), "test": int(real_test.sum())}, "runs": {}}
    for test_sp in FAKE_SETS:
        other = [s for s in FAKE_SETS if s != test_sp]
        tool = MODERN_SETS[test_sp][1]
        for name, masks in (("A. GenImage only", {}),
                            ("B. + other tool (no RealVN)", {sp: all_rows(sp) for sp in other}),
                            ("C. + other tool + RealVN train half",
                             {**{sp: all_rows(sp) for sp in other}, "modern_real": real_train})):
            clf, _, thr = fit_masks(masks)
            rep["runs"][f"{name} -> {tool}"] = evaluate(clf, thr, test_sp)
    rep["runs"] = dict(sorted(rep["runs"].items()))

    # Final model + threshold calibrated on Vietnamese real photos via K-fold out-of-fold predictions:
    # every hand-collected image is scored by a model that did not see it.
    fold = {sp: np.arange(n_rows[sp]) % CV_FOLDS for sp in MODERN_SETS}
    oof = {sp: np.zeros(n_rows[sp]) for sp in MODERN_SETS}
    for k in range(CV_FOLDS):
        clf_k, _, _ = fit_masks({sp: fold[sp] != k for sp in MODERN_SETS})
        for sp in MODERN_SETS:
            oof[sp][fold[sp] == k] = clf_k.predict_proba(F[sp, "chat", 0][fold[sp] == k])[:, 1]
    clf_all, c_all, thr_gen = fit_masks({sp: all_rows(sp) for sp in MODERN_SETS})
    thr_vn = threshold_for_real_fpr(oof["modern_real"], TARGET_FPR_VN)
    thr_final = max(thr_gen, thr_vn)
    rep["final"] = {
        "C": c_all, "threshold_genimage_val": thr_gen, "threshold_realvn_oof": thr_vn, "threshold": thr_final,
        "target_fpr_realvn": TARGET_FPR_VN, "cv_folds": CV_FOLDS,
        "genimage_test": metrics(ys["test"], clf_all.predict_proba(F["test", "chat", 0])[:, 1], thr_final),
        "oof": {f"{name} @ {MODERN_SETS[sp][1]}": confusion(oof[sp], oof["modern_real"], t)
                for sp in FAKE_SETS for name, t in (("GenImage thr", thr_gen), ("final thr", thr_final))},
    }
    save_head(clf_all, thr_final, c_all, args.backbone, AI_OUT / "head.json")
    (AI_OUT / "report_modern.json").write_text(json.dumps(rep, indent=2), encoding="utf-8")
    (AI_OUT / "report_modern.md").write_text(render_modern(rep), encoding="utf-8")
    print(render_modern(rep))


def threshold_for_real_fpr(p_real: np.ndarray, target: float) -> float:
    """Lowest threshold that flags at most floor(target * n) of the real photos (real photos only, no ROC needed)."""
    desc = np.sort(p_real)[::-1]
    allowed = int(np.floor(target * len(desc)))
    if allowed >= len(desc):
        return 0.0
    return float(np.nextafter(desc[allowed], np.inf))  # strictly above the (allowed+1)-th highest score


def confusion(p_fake: np.ndarray, p_real: np.ndarray, thr: float) -> dict:
    tp, fn = int((p_fake >= thr).sum()), int((p_fake < thr).sum())
    fp, tn = int((p_real >= thr).sum()), int((p_real < thr).sum())
    prec = tp / (tp + fp) if tp + fp else 0.0
    rec = tp / (tp + fn) if tp + fn else 0.0
    return {"tp": tp, "fn": fn, "fp": fp, "tn": tn, "tpr": rec, "fpr_realvn": fp / (fp + tn) if fp + tn else 0.0,
            "precision": prec, "f1": 2 * prec * rec / (prec + rec) if prec + rec else 0.0,
            "n_fake": tp + fn, "n_realvn": fp + tn}


def render_modern(r: dict) -> str:
    n = r["n_realvn"]
    lines = ["# Modern generators vs matching real photos", "",
             f"RealVN real photos: {n['train']} train half / {n['test']} test half. Threshold: FPR<=2% on GenImage val.",
             "", ("| Config -> test tool | AUC vs RealVN | TPR chat | TPR original | FPR RealVN | Precision | F1 | "
             "FPR GenImage |"), "|---|---|---|---|---|---|---|---|"]
    for k, v in r["runs"].items():
        lines.append(f"| {k} | {_fmt(v['auc_vs_realvn'])} | {_fmt(v['tpr'])} | {_fmt(v['tpr_clean'])} | "
                     f"{_fmt(v['fpr_realvn'])} | {_fmt(v['precision'])} | {_fmt(v['f1'])} | {_fmt(v['fpr_genimage'])} |")
    first = next(iter(r["runs"].values()))
    for key, title in (("tpr_by_cat", "AI images caught per category"),
                       ("fpr_by_cat", "Real photos falsely flagged per category (RealVN test half)")):
        cats = list(first[key])
        lines += ["", f"## {title}", "", "| Config -> test tool | " + " | ".join(cats) + " |",
                  "|---|" + "---|" * len(cats)]
        lines += [f"| {k} | " + " | ".join(v[key].get(c, "-") for c in cats) + " |" for k, v in r["runs"].items()]
    f = r["final"]
    lines += ["", "## Final model (GenImage + ChatGPT + Gemini + all RealVN)", "",
              (f"C={f['C']}; threshold GenImage val (FPR<=2%) = {f['threshold_genimage_val']:.3f}; "
              f"threshold RealVN {f['cv_folds']}-fold OOF (FPR<={f['target_fpr_realvn']:.0%}) = "
              f"{f['threshold_realvn_oof']:.3f}; **final = {f['threshold']:.3f}**"), "",
              (f"GenImage test at final threshold: AUC={_fmt(f['genimage_test'].get('auc'))}, "
              f"TPR={_fmt(f['genimage_test']['tpr'])}, FPR={_fmt(f['genimage_test']['fpr'])}"), "",
              "Out-of-fold estimate (same tools seen in training):", "",
              "| Threshold @ tool | TP | FN | FP | TN | Recall | FPR RealVN | Precision | F1 |",
              "|---|---|---|---|---|---|---|---|---|"]
    for k, v in f["oof"].items():
        lines.append(f"| {k} | {v['tp']} | {v['fn']} | {v['fp']} | {v['tn']} | {_fmt(v['tpr'])} | "
                     f"{_fmt(v['fpr_realvn'])} | {_fmt(v['precision'])} | {_fmt(v['f1'])} |")
    return "\n".join(lines) + "\n"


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


BANNER_REPEATS = (0, 1, 2)  # fold shuffles: metrics at a 5% FPR threshold swing a lot with a single split
TARGET_FPR_BANNER = 0.05


def cmd_banner(args) -> None:
    """Ad banners (ChatGPT/Gemini vs real Vietnamese banners) on top of the photo model.

    1. The photo model (GenImage + photo sets, deployed head.json threshold) applied to banners as-is.
    2. Cross-tool: + the other tool's banners + real banners half a -> tested on half b (AUC is the main number).
    3. Combined model (GenImage + photos + banners): K-fold out-of-fold scores repeated over fold shuffles; one
       threshold keeping false positives <= 5% on real photos AND real banners. Saved to head_combined.json.
    """
    sets = {**MODERN_SETS, **BANNER_SETS}
    base, rows = load_manifest(), load_modern_rows(sets)
    jobs = [(sp, "chat", sd) for sp in sets for sd in MODERN_SEEDS] + [(sp, "clean", 0) for sp in sets]
    todo = [j for j in jobs if not feat_path(args.backbone, *j).exists()]
    if todo:
        model = load_clip(args.backbone, args.device)
        for sp, mode, sd in todo:
            extract(args, model, rows, sp, mode, sd)
    ys = {s: np.array([r["label"] for r in rows_of(base, s)]) for s in ("train", "val", "test")}
    F = {(s, m, sd): np.load(feat_path(args.backbone, s, m, sd)) for s, m, sd in FEATURE_JOBS + jobs}
    xtr = np.concatenate([F["train", "chat", 0], F["train", "chat", 1]])
    ytr = np.concatenate([ys["train"], ys["train"]])
    xva, yva = F["val", "chat", 0], ys["val"]
    meta = {sp: rows_of(rows, sp) for sp in sets}
    n = {sp: len(meta[sp]) for sp in sets}
    real_of = {"modern_gpt": "modern_real", "modern_gemini": "modern_real",
               "banner_gpt": "banner_real", "banner_gemini": "banner_real"}

    def fit(masks: dict[str, np.ndarray]):
        xs, yl, ws = [xtr], [ytr], [np.ones(len(ytr))]
        for sp, mask in masks.items():
            for sd in MODERN_SEEDS:
                x = F[sp, "chat", sd][mask]
                xs.append(x); yl.append(np.full(len(x), sets[sp][3])); ws.append(np.full(len(x), MODERN_WEIGHT))
        clf, c, _ = fit_probe(np.concatenate(xs), np.concatenate(yl), xva, yva, np.concatenate(ws))
        return clf, c, threshold_at_fpr(yva, clf.predict_proba(xva)[:, 1])

    def score(clf, sp: str, mask: np.ndarray | None = None) -> np.ndarray:
        x = F[sp, "chat", 0]
        return clf.predict_proba(x if mask is None else x[mask])[:, 1]

    def auc(p_fake, p_real) -> float:
        return float(roc_auc_score(np.r_[np.zeros(len(p_real)), np.ones(len(p_fake))], np.r_[p_real, p_fake]))

    def every(names) -> dict[str, np.ndarray]:
        return {sp: np.ones(n[sp], dtype=bool) for sp in names}

    rep: dict = {"n": n, "photo_model": {}, "cross_tool": {}}

    # 1. photo model as deployed
    thr_photo_deployed = json.loads((AI_OUT / "head.json").read_text(encoding="utf-8"))["threshold"]
    clf_p, _, _ = fit(every(MODERN_SETS))
    p_rb = score(clf_p, "banner_real")
    for sp in BANNER_FAKE:
        p = score(clf_p, sp)
        rep["photo_model"][sets[sp][1]] = {"auc": auc(p, p_rb), "threshold": thr_photo_deployed,
                                           **confusion(p, p_rb, thr_photo_deployed)}

    # 2. cross-tool on banners (threshold chosen on the test half itself -> optimistic; read AUC first)
    half = np.array([r["half"] for r in meta["banner_real"]])
    for sp in BANNER_FAKE:
        other = next(s for s in BANNER_FAKE if s != sp)
        clf, _, _ = fit({**every(MODERN_SETS), **every([other]), "banner_real": half == "a"})
        p, pr = score(clf, sp), score(clf, "banner_real", half == "b")
        rep["cross_tool"][sets[sp][1]] = {"auc": auc(p, pr),
                                          **confusion(p, pr, threshold_for_real_fpr(pr, TARGET_FPR_BANNER))}

    # 3. combined model, repeated K-fold OOF (+ the same folds without banners, to see what banners cost photos)
    oof = {r: {sp: np.zeros(n[sp]) for sp in sets} for r in BANNER_REPEATS}
    oof_p = {r: {sp: np.zeros(n[sp]) for sp in MODERN_SETS} for r in BANNER_REPEATS}
    for r in BANNER_REPEATS:
        rng = np.random.default_rng(r)
        fold = {sp: rng.permutation(np.arange(n[sp]) % CV_FOLDS) for sp in sets}
        for k in range(CV_FOLDS):
            clf, _, _ = fit({sp: fold[sp] != k for sp in sets})
            clf_po, _, _ = fit({sp: fold[sp] != k for sp in MODERN_SETS})
            for sp in sets:
                m = fold[sp] == k
                oof[r][sp][m] = score(clf, sp, m)
                if sp in MODERN_SETS:
                    oof_p[r][sp][m] = score(clf_po, sp, m)

    def pooled(o, sp):
        return np.concatenate([o[r][sp] for r in BANNER_REPEATS])

    clf_all, c_all, thr_gen = fit(every(sets))
    thr_vn = threshold_for_real_fpr(pooled(oof, "modern_real"), TARGET_FPR_VN)
    thr_bn = threshold_for_real_fpr(pooled(oof, "banner_real"), TARGET_FPR_BANNER)
    thr_final = max(thr_gen, thr_vn, thr_bn)
    thr_po = max(thr_gen, threshold_for_real_fpr(pooled(oof_p, "modern_real"), TARGET_FPR_VN))

    def summarize(o, fakes, thr) -> dict:
        out = {}
        for sp in fakes:
            per = [{"auc": auc(o[r][sp], o[r][real_of[sp]]), **confusion(o[r][sp], o[r][real_of[sp]], thr)}
                   for r in BANNER_REPEATS]
            out[sets[sp][1]] = {k: (float(np.mean([p[k] for p in per])), float(np.std([p[k] for p in per])))
                                for k in ("auc", "tpr", "fpr_realvn", "precision", "f1")}
        return out

    rb_cat = np.array([r["category"] for r in meta["banner_real"]])
    rep["combined"] = {
        "C": c_all, "threshold_genimage_val": thr_gen, "threshold_photos": thr_vn, "threshold_banners": thr_bn,
        "threshold": thr_final, "repeats": len(BANNER_REPEATS), "cv_folds": CV_FOLDS,
        "metrics": summarize(oof, list(real_of), thr_final),
        "photo_only_same_folds": {"threshold": thr_po, "metrics": summarize(oof_p, FAKE_SETS, thr_po)},
        "genimage_test": metrics(ys["test"], clf_all.predict_proba(F["test", "chat", 0])[:, 1], thr_final),
        "fp_by_cat_real_banners": {c: f"{int((oof[0]['banner_real'][rb_cat == c] >= thr_final).sum())}/"
                                      f"{int((rb_cat == c).sum())}" for c in sorted(set(rb_cat))},
        "top_real_banners": sorted(((meta["banner_real"][i]["path"], round(float(pooled(oof, "banner_real")
                                     .reshape(len(BANNER_REPEATS), -1).mean(0)[i]), 3))
                                    for i in range(n["banner_real"])), key=lambda t: -t[1])[:10],
    }
    save_head(clf_all, thr_final, c_all, args.backbone, AI_OUT / "head_combined.json")
    (AI_OUT / "report_banner.json").write_text(json.dumps(rep, indent=2), encoding="utf-8")
    (AI_OUT / "report_banner.md").write_text(render_banner(rep), encoding="utf-8")
    print(render_banner(rep))


def render_banner(r: dict) -> str:
    def pct(x):
        return f"{x:.0%}"

    lines = ["# Ad banners: ChatGPT/Gemini vs real Vietnamese banners", "",
             "Sizes: " + ", ".join(f"{k}={v}" for k, v in r["n"].items()), "",
             "## 1. Photo model (deployed, no banners in training) applied to banners", "",
             "| Tool | AUC | Threshold | Recall | FPR real banners | Precision | F1 |", "|---|---|---|---|---|---|---|"]
    for tool, m in r["photo_model"].items():
        lines.append(f"| {tool} | {m['auc']:.3f} | {m['threshold']:.3f} | {pct(m['tpr'])} | {pct(m['fpr_realvn'])} "
                     f"| {m['precision']:.2f} | {m['f1']:.2f} |")
    lines += ["", "## 2. Cross-tool: trained with the other tool's banners + half of the real banners", "",
              "Threshold picked on the test half itself (FPR <= 5%): optimistic, read AUC first.", "",
              "| Test tool | AUC | Recall | FPR real banners | Precision | F1 |", "|---|---|---|---|---|---|"]
    for tool, m in r["cross_tool"].items():
        lines.append(f"| {tool} | {m['auc']:.3f} | {pct(m['tpr'])} | {pct(m['fpr_realvn'])} | {m['precision']:.2f} "
                     f"| {m['f1']:.2f} |")
    c = r["combined"]
    lines += ["", "## 3. Combined model (GenImage + photos + banners)", "",
              (f"C={c['C']}; thresholds: GenImage val {c['threshold_genimage_val']:.3f}, real photos "
               f"{c['threshold_photos']:.3f}, real banners {c['threshold_banners']:.3f} -> **final "
               f"{c['threshold']:.3f}**. {c['cv_folds']}-fold out-of-fold x {c['repeats']} fold shuffles "
               "(mean ± std)."),
              "", "| Set | AUC | Recall | FPR on matching real set | Precision | F1 |", "|---|---|---|---|---|---|"]

    def row(name, m):
        return (f"| {name} | {m['auc'][0]:.3f} ± {m['auc'][1]:.3f} | {pct(m['tpr'][0])} ± {pct(m['tpr'][1])} | "
                f"{pct(m['fpr_realvn'][0])} | {m['precision'][0]:.2f} | {m['f1'][0]:.2f} ± {m['f1'][1]:.2f} |")

    lines += [row(k, m) for k, m in c["metrics"].items()]
    po = c["photo_only_same_folds"]
    lines += ["", f"Same folds, photo-only model (no banners), threshold {po['threshold']:.3f}:", "",
              "| Set | AUC | Recall | FPR real photos | Precision | F1 |", "|---|---|---|---|---|---|"]
    lines += [row(k, m) for k, m in po["metrics"].items()]
    g = c["genimage_test"]
    lines += ["", f"GenImage test at final threshold: AUC={g['auc']:.3f}, TPR={g['tpr']:.3f}, FPR={g['fpr']:.3f}", "",
              "Real banners flagged per category (shuffle 0): "
              + ", ".join(f"{k} {v}" for k, v in c["fp_by_cat_real_banners"].items()), "",
              "Most AI-looking real banners (mean OOF p_ai): "
              + ", ".join(f"{p.split('/')[-1]} {s}" for p, s in c["top_real_banners"]), ""]
    return "\n".join(lines)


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
    return chat_degrade(open_row(row), random.Random(7_000_003 + i))


# ---------------------------------------------------------------- cli
def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")  # Windows console defaults to cp1252
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["extract", "train", "modern", "banner", "export", "all"])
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
    if args.cmd == "modern":
        cmd_modern(args)
    if args.cmd == "banner":
        cmd_banner(args)
    if args.cmd in ("export", "all"):
        cmd_export(args)


if __name__ == "__main__":
    main()
