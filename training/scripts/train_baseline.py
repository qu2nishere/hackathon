"""Train TF-IDF (char + word) + LogisticRegression baseline and export baseline.joblib.

IMPORTANT for server compatibility:
- baseline.joblib contains ONLY pure scikit-learn objects (FeatureUnion + LogisticRegression),
  with NO custom Python functions inside, so server can safely joblib.load() regardless of module path.
- Server MUST call preprocess(text) before passing [clean_text] to model.predict_proba().
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import FeatureUnion, Pipeline

from evaluate import evaluate_model_on_df, save_predictions
from preprocess import PREPROCESS_VERSION, preprocess


def build_baseline_pipeline(min_df: int = 2, c_value: float = 1.0) -> Pipeline:
    """Build pure-sklearn TF-IDF (char_wb 2-5 + word 1-2) + LogisticRegression pipeline."""
    features = FeatureUnion(
        transformer_list=[
            (
                "char_tfidf",
                TfidfVectorizer(
                    analyzer="char_wb",
                    ngram_range=(2, 5),
                    min_df=min_df,
                    sublinear_tf=True,
                    lowercase=False,
                ),
            ),
            (
                "word_tfidf",
                TfidfVectorizer(
                    analyzer="word",
                    ngram_range=(1, 2),
                    min_df=min_df,
                    sublinear_tf=True,
                    lowercase=False,
                    token_pattern=r"(?u)<[A-Z]+>|\b\w+\b",
                ),
            ),
        ]
    )

    clf = LogisticRegression(
        C=c_value,
        class_weight="balanced",
        max_iter=2000,
        random_state=42,
    )

    return Pipeline([("features", features), ("clf", clf)])


def main() -> int:
    parser = argparse.ArgumentParser(description="Train TF-IDF + LogisticRegression baseline.")
    parser.add_argument("--train", required=True, help="Path to train.csv")
    parser.add_argument("--val", required=True, help="Path to val.csv")
    parser.add_argument(
        "--test",
        default=None,
        help="Optional path to test.csv (ONLY pass at T+18 model lock!).",
    )
    parser.add_argument("--out-dir", required=True, help="Output directory for baseline artifacts.")
    parser.add_argument("--min-df", type=int, default=2, help="min_df for TfidfVectorizer (default: 2).")
    parser.add_argument("--c", type=float, default=1.0, help="Inverse regularization C (default: 1.0).")
    parser.add_argument("--threshold", type=float, default=0.5, help="Classification threshold (default: 0.5).")
    args = parser.parse_args()

    train_df = pd.read_csv(args.train, dtype=str, keep_default_na=False)
    val_df = pd.read_csv(args.val, dtype=str, keep_default_na=False)

    X_train = [preprocess(t) for t in train_df["text"].tolist()]
    y_train = train_df["label"].astype(int).to_numpy()

    pipeline = build_baseline_pipeline(min_df=args.min_df, c_value=args.c)
    pipeline.fit(X_train, y_train)

    def predict_proba_fn(clean_texts: list[str]) -> np.ndarray:
        return pipeline.predict_proba(clean_texts)[:, 1]

    val_metrics, val_preds = evaluate_model_on_df(
        val_df, predict_proba_fn, threshold=args.threshold
    )

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    model_path = out_dir / "baseline.joblib"
    joblib.dump(pipeline, model_path)
    (out_dir / "preprocess_version.txt").write_text(PREPROCESS_VERSION + "\n", encoding="utf-8")
    save_predictions(val_preds, out_dir / "val_predictions_baseline.csv")

    report: dict[str, object] = {
        "model_type": "tfidf_logreg_baseline",
        "sklearn_version": sklearn.__version__,
        "joblib_version": joblib.__version__,
        "hyperparameters": {"min_df": args.min_df, "C": args.c, "class_weight": "balanced"},
        "train_samples": len(train_df),
        "val": val_metrics,
    }

    if args.test:
        test_df = pd.read_csv(args.test, dtype=str, keep_default_na=False)
        test_metrics, test_preds = evaluate_model_on_df(
            test_df, predict_proba_fn, threshold=args.threshold
        )
        report["test"] = test_metrics
        save_predictions(test_preds, out_dir / "test_predictions_baseline.csv")

    metrics_path = out_dir / "metrics_baseline.json"
    metrics_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    print("=== BASELINE TRAINING DONE ===")
    print(f"  Model saved   : {model_path}")
    print(f"  Val F1 (scam) : {val_metrics['overall']['f1_scam']}")
    print(f"  Val Precision : {val_metrics['overall']['precision_scam']}")
    print(f"  Val Recall    : {val_metrics['overall']['recall_scam']}")
    print(f"  Val HardNeg FP: {val_metrics['hard_negatives']}")
    print(f"  Val No-Accent : {val_metrics['no_accent']['f1_scam']}")
    if args.test:
        print(f"  Test F1 (scam): {report['test']['overall']['f1_scam']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
