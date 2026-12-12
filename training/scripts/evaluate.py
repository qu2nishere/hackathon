"""Shared evaluation metrics and error-analysis export for Baseline and viSoBERT.

Covers document.md section 9.8 and ke-hoach-ml-2-nguoi.md section 3 (T+13 decision):
- Scam F1, Precision, Recall, ROC-AUC, Confusion Matrix
- Hard-negative False Positive Rate (FPR) at threshold=0.50 and fusion thresholds
- No-accent robustness (strip_accents on eval texts)
- val_predictions.csv export for Person A's error analysis
"""

from __future__ import annotations

import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable

import numpy as np
import pandas as pd
from sklearn.metrics import (
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)

from preprocess import PREPROCESS_VERSION, preprocess, strip_accents


def get_git_commit() -> str:
    try:
        out = subprocess.check_output(
            ["git", "rev-parse", "--short", "HEAD"],
            stderr=subprocess.DEVNULL,
            text=True,
        ).strip()
        return out or "unknown"
    except Exception:
        return "unknown"


def compute_binary_metrics(
    y_true: np.ndarray,
    probs: np.ndarray,
    threshold: float = 0.5,
) -> dict[str, object]:
    y_pred = (probs >= threshold).astype(int)
    cm = confusion_matrix(y_true, y_pred, labels=[0, 1])
    tn, fp, fn, tp = (int(cm[0, 0]), int(cm[0, 1]), int(cm[1, 0]), int(cm[1, 1]))

    try:
        auc = float(roc_auc_score(y_true, probs))
    except ValueError:
        auc = None

    return {
        "threshold": threshold,
        "f1_scam": round(float(f1_score(y_true, y_pred, pos_label=1, zero_division=0)), 4),
        "precision_scam": round(float(precision_score(y_true, y_pred, pos_label=1, zero_division=0)), 4),
        "recall_scam": round(float(recall_score(y_true, y_pred, pos_label=1, zero_division=0)), 4),
        "roc_auc": round(auc, 4) if auc is not None else None,
        "confusion_matrix": {"tn": tn, "fp": fp, "fn": fn, "tp": tp},
    }


def compute_hard_negative_metrics(
    df: pd.DataFrame,
    probs: np.ndarray,
    threshold: float = 0.5,
    fusion_text_weight: float = 0.85,
) -> dict[str, object]:
    """Measure false positive rate specifically on is_hard_negative == 1."""
    hn_mask = (df["is_hard_negative"].astype(int) == 1).to_numpy()
    n_hn = int(hn_mask.sum())
    if n_hn == 0:
        return {"count": 0, "fpr_at_0_5": None, "fusion_suspicious_rate": None, "fusion_dangerous_rate": None}

    hn_probs = probs[hn_mask]
    fp_05 = int((hn_probs >= threshold).sum())
    # Simulate text-only fusion risk_score = fusion_text_weight * p_text
    fusion_scores = fusion_text_weight * hn_probs
    suspicious = int((fusion_scores >= 0.40).sum())
    dangerous = int((fusion_scores >= 0.75).sum())

    return {
        "count": n_hn,
        "fp_at_0_5": fp_05,
        "fpr_at_0_5": round(fp_05 / n_hn, 4),
        "fusion_text_weight": fusion_text_weight,
        "fusion_suspicious_count": suspicious,
        "fusion_suspicious_rate": round(suspicious / n_hn, 4),
        "fusion_dangerous_count": dangerous,
        "fusion_dangerous_rate": round(dangerous / n_hn, 4),
    }


def evaluate_model_on_df(
    df: pd.DataFrame,
    predict_proba_fn: Callable[[list[str]], np.ndarray],
    threshold: float = 0.5,
    fusion_text_weight: float = 0.85,
) -> tuple[dict[str, object], pd.DataFrame]:
    """Evaluate a model on a split DataFrame (val or test) and return metrics + predictions."""
    y_true = df["label"].astype(int).to_numpy()
    clean_texts = [preprocess(t) for t in df["text"].tolist()]
    probs = np.asarray(predict_proba_fn(clean_texts), dtype=float)

    # No-accent evaluation (document.md section 9.8)
    no_accent_texts = [strip_accents(t) for t in clean_texts]
    probs_no_accent = np.asarray(predict_proba_fn(no_accent_texts), dtype=float)

    metrics = {
        "n_samples": len(df),
        "n_scam": int((y_true == 1).sum()),
        "n_normal": int((y_true == 0).sum()),
        "overall": compute_binary_metrics(y_true, probs, threshold=threshold),
        "hard_negatives": compute_hard_negative_metrics(
            df, probs, threshold=threshold, fusion_text_weight=fusion_text_weight
        ),
        "no_accent": compute_binary_metrics(y_true, probs_no_accent, threshold=threshold),
        "preprocess_version": PREPROCESS_VERSION,
        "git_commit": get_git_commit(),
        "evaluated_at_utc": datetime.now(timezone.utc).isoformat(),
    }

    preds = df[["id", "text", "label", "category", "source", "platform", "is_hard_negative"]].copy()
    preds["prob_scam"] = np.round(probs, 5)
    preds["pred_label"] = (probs >= threshold).astype(int)
    preds["is_error"] = (preds["pred_label"] != preds["label"].astype(int)).astype(int)
    preds["abs_error"] = np.round(np.abs(probs - preds["label"].astype(int)), 5)
    preds = preds.sort_values(by=["is_error", "abs_error"], ascending=[False, False]).reset_index(drop=True)

    return metrics, preds


def save_predictions(preds: pd.DataFrame, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    preds.to_csv(path, index=False, encoding="utf-8")
