"""Group-aware stratified train/val/test split with strict anti-leakage checks.

Enforces:
1. Synthetic, team_written and train_only=1 samples ONLY go to train.csv (never val/test).
2. Near-duplicate groups (group_id) never cross split boundaries.
3. No clean_text overlap between train, val, and test.
4. Warns if synthetic exceeds 40% of train.csv (section 5 of ke-hoach-ml-2-nguoi.md).
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np
import pandas as pd

from preprocess import preprocess

TRAIN_ONLY_SOURCES = {"synthetic", "team_written"}


def is_train_only(df: pd.DataFrame) -> pd.Series:
    """Mask rows that must never be evaluated on. CSVs without the column count as 0."""
    mask = df["source"].isin(TRAIN_ONLY_SOURCES)
    if "train_only" in df.columns:
        mask |= pd.to_numeric(df["train_only"], errors="coerce").fillna(0) == 1
    return mask


def _assign_groups_to_splits(
    real_df: pd.DataFrame,
    val_ratio: float,
    test_ratio: float,
    seed: int = 42,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Stratify real messages at the group_id level into train / val / test.

    Groups are stratified by (label, is_hard_negative) so small categories do not
    crash StratifiedGroupKFold while preserving class & hard-negative balance.
    """
    rng = np.random.default_rng(seed)

    # Summarize each group by its size and primary stratification key
    grp_rows = []
    for gid, gdf in real_df.groupby("group_id", sort=True):
        label = int(gdf["label"].mode().iloc[0])
        is_hn = int(gdf["is_hard_negative"].max()) if label == 0 else 0
        # Stratify key: 0=normal_easy, 1=normal_hard_neg, 2=scam
        stratum = 2 if label == 1 else (1 if is_hn == 1 else 0)
        grp_rows.append({"group_id": gid, "size": len(gdf), "stratum": stratum})

    grp_df = pd.DataFrame(grp_rows)

    train_gids: set[str] = set()
    val_gids: set[str] = set()
    test_gids: set[str] = set()

    for stratum, sdf in grp_df.groupby("stratum", sort=True):
        # Shuffle groups deterministically, then greedy-assign by target row counts
        shuffled = sdf.iloc[rng.permutation(len(sdf))].reset_index(drop=True)
        total_rows = int(shuffled["size"].sum())
        target_test = max(1, round(total_rows * test_ratio)) if total_rows >= 3 else 0
        target_val = max(1, round(total_rows * val_ratio)) if total_rows >= 3 else 0

        cur_test = 0
        cur_val = 0
        for row in shuffled.itertuples(index=False):
            if cur_test < target_test:
                test_gids.add(row.group_id)
                cur_test += row.size
            elif cur_val < target_val:
                val_gids.add(row.group_id)
                cur_val += row.size
            else:
                train_gids.add(row.group_id)

    train_real = real_df[real_df["group_id"].isin(train_gids)].copy()
    val_df = real_df[real_df["group_id"].isin(val_gids)].copy()
    test_df = real_df[real_df["group_id"].isin(test_gids)].copy()
    return train_real, val_df, test_df


def verify_splits(
    train_df: pd.DataFrame,
    val_df: pd.DataFrame,
    test_df: pd.DataFrame,
) -> None:
    """Assert zero leakage across train/val/test."""
    # 1. No synthetic, team_written or train_only=1 rows in val/test
    for name, part in [("val", val_df), ("test", test_df)]:
        bad = part[is_train_only(part)]
        if len(bad) > 0:
            raise AssertionError(f"Leakage: {name} contains {len(bad)} train-only rows!")

    # 2. No group_id overlap
    g_train = set(train_df["group_id"])
    g_val = set(val_df["group_id"])
    g_test = set(test_df["group_id"])
    if g_train & g_val:
        raise AssertionError(f"group_id overlap between train and val: {len(g_train & g_val)}")
    if g_train & g_test:
        raise AssertionError(f"group_id overlap between train and test: {len(g_train & g_test)}")
    if g_val & g_test:
        raise AssertionError(f"group_id overlap between val and test: {len(g_val & g_test)}")

    # 3. No clean_text overlap
    t_train = set(train_df["text"].apply(preprocess))
    t_val = set(val_df["text"].apply(preprocess))
    t_test = set(test_df["text"].apply(preprocess))
    if t_train & t_val:
        raise AssertionError(f"clean_text overlap between train and val: {len(t_train & t_val)}")
    if t_train & t_test:
        raise AssertionError(f"clean_text overlap between train and test: {len(t_train & t_test)}")
    if t_val & t_test:
        raise AssertionError(f"clean_text overlap between val and test: {len(t_val & t_test)}")


def split_dataset(
    df: pd.DataFrame,
    val_ratio: float = 0.15,
    test_ratio: float = 0.15,
    seed: int = 42,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    work = df.copy()
    work["label"] = work["label"].astype(int)
    work["is_hard_negative"] = work["is_hard_negative"].astype(int)

    train_only_mask = is_train_only(work)
    train_only_df = work[train_only_mask].copy()
    real_df = work[~train_only_mask].copy()

    if len(real_df) < 10:
        raise ValueError(f"Too few real samples ({len(real_df)}) to split into train/val/test.")

    train_real, val_df, test_df = _assign_groups_to_splits(
        real_df, val_ratio=val_ratio, test_ratio=test_ratio, seed=seed
    )

    # Exclude train_only rows whose group_id leaked into val/test
    blocked_groups = set(val_df["group_id"]) | set(test_df["group_id"])
    leaked_synth = train_only_df["group_id"].isin(blocked_groups)
    if leaked_synth.any():
        print(
            f"[WARN] Dropped {int(leaked_synth.sum())} train-only rows "
            f"sharing group_id with val/test.",
            file=sys.stderr,
        )
        train_only_df = train_only_df[~leaked_synth].copy()

    train_df = pd.concat([train_real, train_only_df], ignore_index=True)
    train_df = train_df.sample(frac=1.0, random_state=seed).reset_index(drop=True)
    val_df = val_df.reset_index(drop=True)
    test_df = test_df.reset_index(drop=True)

    verify_splits(train_df, val_df, test_df)
    return train_df, val_df, test_df


def _print_split_stats(name: str, part: pd.DataFrame) -> None:
    n = len(part)
    n_scam = int((part["label"] == 1).sum())
    n_norm = int((part["label"] == 0).sum())
    n_hn = int((part["is_hard_negative"] == 1).sum())
    n_synth = int((part["source"] == "synthetic").sum())
    synth_pct = (100.0 * n_synth / n) if n else 0.0
    print(
        f"  {name:5s}: total={n:4d} | scam={n_scam:4d} | normal={n_norm:4d} "
        f"| hard_neg={n_hn:3d} | synthetic={n_synth:3d} ({synth_pct:.1f}%)"
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Split cleaned dataset into train/val/test.")
    parser.add_argument("--input", required=True, help="Cleaned CSV path.")
    parser.add_argument("--out-dir", required=True, help="Output directory for train/val/test CSVs.")
    parser.add_argument("--val-ratio", type=float, default=0.15)
    parser.add_argument("--test-ratio", type=float, default=0.15)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    df = pd.read_csv(args.input, dtype=str, keep_default_na=False)
    train_df, val_df, test_df = split_dataset(
        df, val_ratio=args.val_ratio, test_ratio=args.test_ratio, seed=args.seed
    )

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    train_df.to_csv(out_dir / "train.csv", index=False, encoding="utf-8")
    val_df.to_csv(out_dir / "val.csv", index=False, encoding="utf-8")
    test_df.to_csv(out_dir / "test.csv", index=False, encoding="utf-8")

    print("=== SPLIT SUMMARY (ZERO LEAKAGE VERIFIED) ===")
    _print_split_stats("train", train_df)
    _print_split_stats("val", val_df)
    _print_split_stats("test", test_df)

    synth_ratio = (train_df["source"] == "synthetic").mean() if len(train_df) else 0.0
    if synth_ratio > 0.40:
        print(
            f"[WARN] Synthetic ratio in train is {synth_ratio:.1%} (> 40% limit in plan)!",
            file=sys.stderr,
        )
    print(f"Saved splits to: {out_dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
