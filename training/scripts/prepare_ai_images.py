"""Download a few Tiny-GenImage parquet shards, unpack the images, delete each shard.

Output: training/data/raw/ai_image/images/<generator>/<n>.<ext> + manifest.jsonl (gitignored).
Shards interleave real/fake and all generators, so a few shards give a balanced sample.
Bandwidth-aware: one shard (~450 MB) is on disk at a time; default = the 4 validation shards (~1.74 GB).

Usage:
  set HF_TOKEN=...   (optional, raises rate limits)
  python training/scripts/prepare_ai_images.py
  python training/scripts/prepare_ai_images.py --shards data/validation-00000-of-00004.parquet
"""

from __future__ import annotations

import argparse
import io
import json
from collections import Counter
from pathlib import Path

import pyarrow.parquet as pq
from ai_image_common import AI_DATA, AI_IMAGES, MANIFEST
from PIL import Image

REPO = "TheKernel01/Tiny-GenImage"
DEFAULT_SHARDS = [f"data/validation-0000{i}-of-00004.parquet" for i in range(4)]
GENERATORS = ["Real", "ADM", "BigGAN", "GLIDE", "Midjourney", "SD14", "SD15", "VQDM", "Wukong"]
MIN_SIDE = 64
ALLOWED_FORMATS = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}


def split_of(n: int) -> str:
    """Deterministic 70/15/15 split by per-generator index."""
    r = n % 20
    return "train" if r < 14 else ("val" if r < 17 else "test")


def image_format(data: bytes) -> str | None:
    try:
        with Image.open(io.BytesIO(data)) as im:
            fmt = im.format or ""
            ok = fmt in ALLOWED_FORMATS and min(im.size) >= MIN_SIDE
            im.verify()
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        return None
    return fmt if ok else None


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--shards", nargs="+", default=DEFAULT_SHARDS)
    ap.add_argument("--keep-shards", action="store_true", help="do not delete shards after unpacking")
    args = ap.parse_args()

    from huggingface_hub import hf_hub_download

    shard_dir = AI_DATA / "_shards"
    AI_IMAGES.mkdir(parents=True, exist_ok=True)
    # Resume: continue numbering from the existing manifest and skip shards already unpacked
    counts: Counter[str] = Counter()
    done: set[str] = set()
    if MANIFEST.exists():
        for line in MANIFEST.read_text(encoding="utf-8").splitlines():
            rec = json.loads(line)
            counts[rec["generator"]] += 1
            done.add(rec["shard"])
    skipped = 0
    with MANIFEST.open("a", encoding="utf-8") as mf:
        for shard in args.shards:
            if shard in done:
                print(f"{shard}: already unpacked, skipping")
                continue
            path = Path(hf_hub_download(REPO, shard, repo_type="dataset", local_dir=shard_dir))
            table = pq.read_table(path, columns=["image", "generator"])
            for img, gen_id in zip(table.column("image").to_pylist(), table.column("generator").to_pylist(),
                                   strict=True):
                data: bytes | None = (img or {}).get("bytes")
                fmt = image_format(data) if data else None
                if fmt is None or data is None:
                    skipped += 1
                    continue
                gen = GENERATORS[gen_id]
                n = counts[gen]
                rel = Path(gen) / f"{n:05d}.{ALLOWED_FORMATS[fmt]}"
                (AI_IMAGES / gen).mkdir(exist_ok=True)
                (AI_IMAGES / rel).write_bytes(data)
                rec = {"path": rel.as_posix(), "label": 0 if gen == "Real" else 1, "generator": gen,
                       "split": split_of(n), "format": fmt, "shard": shard}
                mf.write(json.dumps(rec) + "\n")
                counts[gen] += 1
            del table
            if not args.keep_shards:
                path.unlink()
            print(f"{shard}: kept so far {dict(counts)} skipped {skipped}", flush=True)
    print("done. manifest:", MANIFEST)


if __name__ == "__main__":
    main()
