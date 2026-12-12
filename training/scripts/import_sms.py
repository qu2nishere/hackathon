"""Convert vietnamese_sms_dataset (CC BY 4.0) into the project CSV schema.

Outputs:
1. --out-all        : Full converted CSV (all labels) for draft baseline / later subsampling.
2. --out-for-review : Deduplicated label=1 rows ready for Person A to re-label & add category.
"""

from __future__ import annotations

import argparse
import re
from pathlib import Path

import pandas as pd

from clean import SCHEMA_COLUMNS
from preprocess import has_url, preprocess

DATASET_URL = "https://github.com/trannguyenthaituan251209/vietnamese_sms_dataset"

# Heuristic to flag likely hard negatives among label=0 SMS (bank, OTP, delivery, promo)
_HARD_NEG_RE = re.compile(
    r"(?:otp|mã xác|xác thực|chuyển khoản|số dư|sd:|biến động|tài khoản|tk\b|vnd|vnđ"
    r"|đơn hàng|giao hàng|shopee|lazada|ghtk|ghn|khuyến m[aạ]i|ưu đãi|\[qc\]|\[money\])",
    flags=re.IGNORECASE,
)


def convert_sms_dataset(input_csv: Path) -> pd.DataFrame:
    raw = pd.read_csv(input_csv, dtype=str, keep_default_na=False)
    if "message" not in raw.columns or "label" not in raw.columns:
        raise ValueError(f"Expected 'message' and 'label' columns, got {list(raw.columns)}")

    out = pd.DataFrame(columns=SCHEMA_COLUMNS)
    out["id"] = raw.get("message_id", "").astype(str).str.strip()
    out["text"] = raw["message"].astype(str).str.replace(r"\r\n|\r|\n", " ", regex=True).str.strip()
    out["label"] = pd.to_numeric(raw["label"], errors="coerce").fillna(-1).astype(int)
    out = out[out["label"].isin([0, 1])].copy()

    out["category"] = out["label"].map(lambda x: "none" if x == 0 else "")
    out["source"] = "public_dataset"
    out["platform"] = "sms"
    out["has_link"] = out["text"].apply(has_url).astype(int)
    out["is_hard_negative"] = [
        1 if (lbl == 0 and bool(_HARD_NEG_RE.search(txt))) else 0
        for txt, lbl in zip(out["text"], out["label"])
    ]
    out["annotator"] = "public_sms"
    out["source_url"] = DATASET_URL
    out["needs_review"] = 0
    out["group_id"] = ""
    out["train_only"] = 0

    return out[SCHEMA_COLUMNS].reset_index(drop=True)


def main() -> int:
    parser = argparse.ArgumentParser(description="Convert vietnamese_sms_dataset to project CSV schema.")
    parser.add_argument(
        "--input",
        default="training/data/raw/vietnamese_sms_dataset/full_dataset.csv",
        help="Path to full_dataset.csv",
    )
    parser.add_argument(
        "--out-all",
        default="training/data/raw/sms_converted_all.csv",
        help="Output CSV containing all converted rows.",
    )
    parser.add_argument(
        "--out-for-review",
        default="training/data/raw/sms_label1_for_person_a.csv",
        help="Output CSV containing deduplicated label=1 rows for Person A to review.",
    )
    args = parser.parse_args()

    converted = convert_sms_dataset(Path(args.input))

    out_all = Path(args.out_all)
    out_all.parent.mkdir(parents=True, exist_ok=True)
    converted.to_csv(out_all, index=False, encoding="utf-8")

    # Deduplicated label=1 subset for Person A to review & assign categories
    lbl1 = converted[converted["label"] == 1].copy()
    lbl1["_clean"] = lbl1["text"].apply(preprocess)
    lbl1 = lbl1.drop_duplicates(subset=["_clean"], keep="first").drop(columns=["_clean"])
    lbl1["needs_review"] = 1  # Mark for Person A to confirm scam vs harmless spam & set category

    out_rev = Path(args.out_for_review)
    out_rev.parent.mkdir(parents=True, exist_ok=True)
    lbl1.to_csv(out_rev, index=False, encoding="utf-8")

    print("=== IMPORT SMS SUMMARY ===")
    print(f"  Total converted : {len(converted)}")
    print(f"  Label 0 (normal): {int((converted['label'] == 0).sum())} "
          f"(flagged hard_neg: {int((converted['is_hard_negative'] == 1).sum())})")
    print(f"  Label 1 (raw)   : {int((converted['label'] == 1).sum())}")
    print(f"  Label 1 (dedup for Person A): {len(lbl1)} -> {out_rev}")
    print(f"  All converted   : {out_all}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
