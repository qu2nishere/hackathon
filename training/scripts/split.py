"""all.csv → train/val/test (70/15/15), stratify theo label+category, gom theo group_id.
Tập test CHỈ chứa dữ liệu thật (source != synthetic)."""
import pandas as pd
from _paths import DATA
from sklearn.model_selection import StratifiedGroupKFold

SEED = 42


def take_fold(df: pd.DataFrame, n_splits: int) -> tuple[pd.DataFrame, pd.DataFrame]:
    strat = df["label"].astype(str) + "_" + df["category"]
    sgkf = StratifiedGroupKFold(n_splits=n_splits, shuffle=True, random_state=SEED)
    rest_idx, fold_idx = next(sgkf.split(df, strat, groups=df["group_id"]))
    return df.iloc[rest_idx], df.iloc[fold_idx]


def main() -> None:
    df = pd.read_csv(DATA / "processed" / "all.csv")
    real = df[df["source"] != "synthetic"]
    synthetic_groups = set(df.loc[df["source"] == "synthetic", "group_id"])
    real_only = real[~real["group_id"].isin(synthetic_groups)]  # nhóm gốc có synthetic không vào test

    _, test = take_fold(real_only, n_splits=7)            # ≈ 15% tổng
    remain = df[~df["group_id"].isin(set(test["group_id"]))]
    train, val = take_fold(remain, n_splits=6)            # ≈ 15% tổng

    out = DATA / "processed"
    for name, part in [("train", train), ("val", val), ("test", test)]:
        part.to_csv(out / f"{name}.csv", index=False)
        print(f"{name}: {len(part)} mẫu | scam={int(part['label'].sum())} | synthetic={int((part['source'] == 'synthetic').sum())}")


if __name__ == "__main__":
    main()
