"""Gộp mọi CSV trong data/raw → kiểm tra → bỏ trùng → data/processed/all.csv"""
import pandas as pd
from _paths import CATEGORIES, DATA

from app.services.preprocess import clean_text

REQUIRED = ["id", "text", "label", "category", "source"]


def main() -> None:
    files = sorted((DATA / "raw").glob("*.csv"))
    if not files:
        raise SystemExit("Không có file nào trong training/data/raw/")
    df = pd.concat([pd.read_csv(f) for f in files], ignore_index=True)
    missing = [c for c in REQUIRED if c not in df.columns]
    if missing:
        raise SystemExit(f"Thiếu cột: {missing}")

    df["text"] = df["text"].astype(str).str.strip()
    df = df[df["text"].str.len() >= 3]
    df["label"] = df["label"].astype(int)
    bad = df[~df["category"].isin(CATEGORIES) | ~df["label"].isin([0, 1])]
    if len(bad):
        print(f"⚠ Bỏ {len(bad)} dòng sai nhãn/category:\n{bad[['id', 'label', 'category']].head(20)}")
        df = df.drop(bad.index)
    conflict = df[(df["label"] == 0) & (df["category"] != "none")]
    if len(conflict):
        raise SystemExit(f"label=0 nhưng category khác none: {conflict['id'].tolist()[:20]}")

    for col, default in [("platform", "unknown"), ("has_link", 0), ("is_hard_negative", 0),
                         ("annotator", ""), ("group_id", None)]:
        if col not in df.columns:
            df[col] = default
    df["group_id"] = df["group_id"].fillna(df["id"])

    df["_norm"] = df["text"].map(clean_text)
    before = len(df)
    df = df.drop_duplicates("_norm").drop(columns="_norm")
    print(f"Bỏ {before - len(df)} dòng trùng. Còn {len(df)} mẫu.")
    print(df.groupby(["label", "category"]).size().to_string())

    out = DATA / "processed"
    out.mkdir(parents=True, exist_ok=True)
    df.to_csv(out / "all.csv", index=False)


if __name__ == "__main__":
    main()
