"""Clean, validate, deduplicate, and assign group_id to labeled CSV data.

Follows:
- document.md sections 8.3, 9.3, 9.5, Appendix A
- ke-hoach-ml-2-nguoi.md sections 4 & 5
- training/data/LABELING_GUIDE.md
"""

from __future__ import annotations

import argparse
import hashlib
import sys
from pathlib import Path
from typing import Iterable

import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from preprocess import has_url, preprocess

SCHEMA_COLUMNS = [
    "id",
    "text",
    "label",
    "category",
    "source",
    "platform",
    "has_link",
    "is_hard_negative",
    "annotator",
    "source_url",
    "needs_review",
    "group_id",
    "train_only",
]

VALID_SOURCES = {
    "community",
    "news",
    "bank_warning",
    "public_dataset",
    "synthetic",
    "team_written",
    "feedback",
}

VALID_PLATFORMS = {
    "zalo",
    "messenger",
    "telegram",
    "discord",
    "sms",
    "unknown",
}

# Appendix A messages from document.md MUST NEVER enter train/val/test
APPENDIX_A_MESSAGES = [
    "Bên mình đang tuyển CTV làm nhiệm vụ online, mỗi đơn hoa hồng 10-30%, chỉ cần nạp trước 200k để kích hoạt tài khoản nhé",
    "Vietcombank thông báo: tài khoản của quý khách sẽ bị khoá trong 24h. Vui lòng xác minh tại vietcombank-xacminh.top",
    "Alo em ơi chị đang kẹt chút việc, em ck giúp chị 3tr vào stk này, tối chị gửi lại liền nha, gấp lắm",
    "Đây là cán bộ công an quận, anh/chị có liên quan đến vụ án rửa tiền, yêu cầu hợp tác và không được tiết lộ",
    "Bạn đọc giúp mình mã OTP vừa gửi về máy với, mình gửi nhầm số",
    "Chúc mừng bạn trúng thưởng xe SH, phí làm hồ sơ 500k, liên hệ zalo 09xx",
    "Chiều nay 5h đi ăn lẩu không mày",
    "TK 1234xxx890 +2,000,000VND luc 10:15 12/12. SD: 5,430,000VND. ND: tien nha thang 12",
    "Tối qua tao mượn mày 200k, tao ck trả rồi nhé, check giùm",
    "Shopee: Đơn hàng #2412xxx đang được giao, theo dõi tại shopee.vn",
]


class _UnionFind:
    def __init__(self, n: int) -> None:
        self.parent = list(range(n))

    def find(self, x: int) -> int:
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x

    def union(self, a: int, b: int) -> None:
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            if ra < rb:
                self.parent[rb] = ra
            else:
                self.parent[ra] = rb


def _stable_id(text: str) -> str:
    return "msg_" + hashlib.sha1(text.encode("utf-8")).hexdigest()[:12]


def assign_near_duplicate_groups(
    clean_texts: list[str],
    existing_groups: Iterable[str],
    threshold: float = 0.85,
) -> list[str]:
    """Assign shared group_id to near-duplicate messages using char-ngram cosine similarity.

    Preserves existing non-empty group_id links (rows sharing a manual group_id
    are always merged into the same component).
    """
    n = len(clean_texts)
    if n == 0:
        return []

    uf = _UnionFind(n)

    # First, link rows that already share a manual group_id
    manual_map: dict[str, int] = {}
    existing_list = [str(g).strip() if pd.notna(g) else "" for g in existing_groups]
    for idx, gid in enumerate(existing_list):
        if gid:
            if gid in manual_map:
                uf.union(manual_map[gid], idx)
            else:
                manual_map[gid] = idx

    # Next, link near-duplicates via TF-IDF char_wb n-gram cosine similarity
    if n > 1:
        vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), min_df=1)
        mat = vec.fit_transform(clean_texts)
        # Process in chunks to keep memory bounded even for ~10k messages
        chunk_size = 1000
        for start in range(0, n, chunk_size):
            end = min(start + chunk_size, n)
            sims = cosine_similarity(mat[start:end], mat)
            rows, cols = np.where(sims >= threshold)
            for r, c in zip(rows, cols):
                global_r = start + int(r)
                global_c = int(c)
                if global_c > global_r:
                    uf.union(global_r, global_c)

    # Map each connected component to a deterministic group_id
    root_to_gid: dict[int, str] = {}
    group_counter = 1
    result: list[str] = []
    for idx in range(n):
        root = uf.find(idx)
        if root not in root_to_gid:
            # Reuse manual group_id if any member had one
            manual_gid = existing_list[root] or existing_list[idx]
            if manual_gid:
                root_to_gid[root] = manual_gid
            else:
                root_to_gid[root] = f"grp_{group_counter:05d}"
                group_counter += 1
        result.append(root_to_gid[root])
    return result


def clean_dataframe(
    df: pd.DataFrame,
    near_dup_threshold: float = 0.85,
    drop_needs_review: bool = True,
) -> tuple[pd.DataFrame, dict[str, int]]:
    """Validate, clean, deduplicate, and group a combined dataset DataFrame."""
    stats: dict[str, int] = {"input_rows": len(df)}

    # Ensure all schema columns exist
    work = df.copy()
    for col in SCHEMA_COLUMNS:
        if col not in work.columns:
            work[col] = ""

    # Strip whitespace on string fields
    for col in ["text", "category", "source", "platform", "annotator", "source_url", "group_id", "id"]:
        work[col] = work[col].fillna("").astype(str).str.strip()

    # Drop template example rows if someone forgot to delete them
    is_example = work["text"].str.startswith("(VÍ DỤ")
    stats["dropped_template_examples"] = int(is_example.sum())
    work = work[~is_example].copy()

    # Drop empty or too-short texts
    valid_text = work["text"].str.len() >= 3
    stats["dropped_empty_or_short"] = int((~valid_text).sum())
    work = work[valid_text].copy()

    # Filter needs_review == 1, unless train_only == 1 (draft labels may be learned from, never evaluated on)
    for col in ["needs_review", "train_only"]:
        work[col] = pd.to_numeric(work[col], errors="coerce").fillna(0).astype(int)
    stats["kept_needs_review_train_only"] = 0
    if drop_needs_review:
        needs_rev = (work["needs_review"] != 0) & (work["train_only"] != 1)
        stats["kept_needs_review_train_only"] = int(
            ((work["needs_review"] != 0) & (work["train_only"] == 1)).sum()
        )
        stats["dropped_needs_review"] = int(needs_rev.sum())
        work = work[~needs_rev].copy()
    else:
        stats["dropped_needs_review"] = 0

    # Validate label in {0, 1}
    work["label"] = pd.to_numeric(work["label"], errors="coerce")
    valid_label = work["label"].isin([0, 1])
    stats["dropped_invalid_label"] = int((~valid_label).sum())
    work = work[valid_label].copy()
    work["label"] = work["label"].astype(int)

    # Normalize defaults
    work["is_hard_negative"] = (
        pd.to_numeric(work["is_hard_negative"], errors="coerce").fillna(0).astype(int)
    )
    work.loc[work["label"] == 1, "is_hard_negative"] = 0
    work.loc[work["label"] == 0, "category"] = "none"
    work.loc[(work["label"] == 1) & (work["category"] == ""), "category"] = "other_scam"
    work.loc[~work["source"].isin(VALID_SOURCES), "source"] = "community"
    work.loc[~work["platform"].isin(VALID_PLATFORMS), "platform"] = "unknown"

    # Compute has_link and clean_text
    work["has_link"] = work["text"].apply(has_url).astype(int)
    work["_clean_text"] = work["text"].apply(preprocess)

    non_empty_clean = work["_clean_text"].str.len() >= 2
    stats["dropped_empty_after_preprocess"] = int((~non_empty_clean).sum())
    work = work[non_empty_clean].copy()

    # Exclude Appendix A demo/test messages
    appendix_clean = {preprocess(m) for m in APPENDIX_A_MESSAGES}
    is_appendix = work["_clean_text"].isin(appendix_clean)
    stats["dropped_appendix_a"] = int(is_appendix.sum())
    work = work[~is_appendix].copy()

    # Exact deduplication on clean_text: prefer rows usable for evaluation over train-only ones
    work["_source_priority"] = (
        work["source"].isin({"synthetic", "team_written"}) | (work["train_only"] == 1)
    ).astype(int)
    work = work.sort_values(by=["_source_priority"], kind="mergesort")
    before_dedup = len(work)
    work = work.drop_duplicates(subset=["_clean_text"], keep="first").reset_index(drop=True)
    stats["dropped_exact_duplicates"] = before_dedup - len(work)

    # Fill missing IDs deterministically
    empty_id = work["id"] == ""
    work.loc[empty_id, "id"] = work.loc[empty_id, "_clean_text"].apply(_stable_id)

    # Assign near-duplicate group_id
    work["group_id"] = assign_near_duplicate_groups(
        work["_clean_text"].tolist(),
        work["group_id"].tolist(),
        threshold=near_dup_threshold,
    )

    stats["output_rows"] = len(work)
    stats["unique_groups"] = int(work["group_id"].nunique())

    cleaned = work[SCHEMA_COLUMNS].copy()
    return cleaned, stats


def main() -> int:
    parser = argparse.ArgumentParser(description="Clean and deduplicate labeled scam/normal CSVs.")
    parser.add_argument(
        "--inputs",
        nargs="+",
        required=True,
        help="One or more input CSV files (UTF-8).",
    )
    parser.add_argument(
        "--output",
        required=True,
        help="Output path for cleaned CSV.",
    )
    parser.add_argument(
        "--near-dup-threshold",
        type=float,
        default=0.85,
        help="Cosine similarity threshold for near-duplicate grouping (default: 0.85).",
    )
    args = parser.parse_args()

    frames = []
    for path_str in args.inputs:
        p = Path(path_str)
        if not p.exists():
            print(f"[ERROR] Input file not found: {p}", file=sys.stderr)
            return 1
        frames.append(pd.read_csv(p, dtype=str, keep_default_na=False))

    combined = pd.concat(frames, ignore_index=True)
    cleaned, stats = clean_dataframe(combined, near_dup_threshold=args.near_dup_threshold)

    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    cleaned.to_csv(out_path, index=False, encoding="utf-8")

    print("=== CLEAN SUMMARY ===")
    for k, v in stats.items():
        print(f"  {k}: {v}")
    print("\nLabel distribution:")
    print(cleaned["label"].value_counts().to_string())
    print("\nHard negatives:", int((cleaned["is_hard_negative"] == 1).sum()))
    print("Train-only rows:", int((cleaned["train_only"] == 1).sum()))
    print("\nSource distribution:")
    print(cleaned["source"].value_counts().to_string())
    print(f"\nSaved cleaned dataset to: {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
