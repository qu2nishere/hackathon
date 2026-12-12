"""TF-IDF + Logistic Regression → server/models/baseline.joblib + metrics."""
import json

import joblib
import pandas as pd
from _paths import DATA, SERVER_MODELS
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, confusion_matrix, f1_score, precision_score, recall_score, roc_auc_score
from sklearn.pipeline import FeatureUnion, Pipeline

from app.services.preprocess import clean_text, remove_diacritics


def load(split: str) -> tuple[list[str], list[int], pd.DataFrame]:
    df = pd.read_csv(DATA / "processed" / f"{split}.csv")
    return df["text"].astype(str).map(clean_text).tolist(), df["label"].tolist(), df


def metrics(y, prob, threshold=0.5) -> dict:
    pred = [int(p >= threshold) for p in prob]
    return {"f1": f1_score(y, pred), "precision": precision_score(y, pred), "recall": recall_score(y, pred),
            "roc_auc": roc_auc_score(y, prob), "confusion_matrix": confusion_matrix(y, pred).tolist()}


def main() -> None:
    x_train, y_train, _ = load("train")
    x_val, y_val, _ = load("val")
    x_test, y_test, test_df = load("test")

    pipe = Pipeline([
        ("features", FeatureUnion([
            ("char", TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), min_df=2, sublinear_tf=True)),
            ("word", TfidfVectorizer(analyzer="word", ngram_range=(1, 2), min_df=2, sublinear_tf=True)),
        ])),
        ("clf", LogisticRegression(class_weight="balanced", max_iter=2000, C=4.0)),
    ])
    pipe.fit(x_train, y_train)

    result = {
        "val": metrics(y_val, pipe.predict_proba(x_val)[:, 1]),
        "test": metrics(y_test, pipe.predict_proba(x_test)[:, 1]),
    }
    hard = test_df["is_hard_negative"] == 1
    if hard.any():
        hn_prob = pipe.predict_proba([x_test[i] for i in hard[hard].index])[:, 1]
        result["test_hard_negative_false_positive_rate"] = float((hn_prob >= 0.5).mean())
    no_accent = [clean_text(remove_diacritics(t)) for t in test_df["text"].astype(str)]
    result["test_no_diacritics"] = metrics(y_test, pipe.predict_proba(no_accent)[:, 1])

    print(classification_report(y_test, pipe.predict(x_test), target_names=["normal", "scam"]))
    print(json.dumps(result, indent=2, ensure_ascii=False))

    SERVER_MODELS.mkdir(parents=True, exist_ok=True)
    joblib.dump(pipe, SERVER_MODELS / "baseline.joblib")
    (SERVER_MODELS / "baseline_metrics.json").write_text(json.dumps(result, indent=2))
    print(f"Đã lưu {SERVER_MODELS / 'baseline.joblib'}")


if __name__ == "__main__":
    main()
