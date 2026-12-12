"""Data-quality audit for the hand-collected AI-image sets: near-duplicate detection with a 64-bit dHash.

Duplicates matter because RealVN photos are split in halves (train/test): the same photo re-posted on two websites
would leak from train into test and make the false-positive rate look better than it is.

Usage:
  python training/scripts/audit_ai_images.py                 # report + contact sheet of suspicious pairs
  python training/scripts/audit_ai_images.py --max-dist 10   # looser match
"""

from __future__ import annotations

import argparse
import itertools
import json
from pathlib import Path

import numpy as np
from _paths import DATA
from ai_image_common import AI_OUT, load_rgb
from PIL import Image, ImageDraw

FOLDERS = ("real", "gpt", "gemini")
SUFFIXES = {".png", ".jpg", ".jpeg", ".webp"}


def dhash(img: Image.Image, size: int = 8) -> int:
    """Difference hash: compare horizontally adjacent pixels of a (size+1)x size grayscale thumbnail."""
    g = np.asarray(img.convert("L").resize((size + 1, size), Image.LANCZOS), dtype=np.int16)
    bits = (g[:, 1:] > g[:, :-1]).flatten()
    return int("".join("1" if b else "0" for b in bits), 2)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--max-dist", type=int, default=8, help="Hamming distance (of 64 bits) counted as duplicate")
    args = ap.parse_args()

    items: list[tuple[str, int]] = []
    for folder in FOLDERS:
        for f in sorted((DATA / folder).glob("*")):
            if f.is_file() and f.suffix.lower() in SUFFIXES:
                items.append((f"{folder}/{f.name}", dhash(load_rgb(f))))
    pairs = []
    for (a, ha), (b, hb) in itertools.combinations(items, 2):
        d = (ha ^ hb).bit_count()
        if d <= args.max_dist:
            pairs.append({"a": a, "b": b, "dist": d})
    pairs.sort(key=lambda p: p["dist"])
    AI_OUT.mkdir(parents=True, exist_ok=True)
    (AI_OUT / "audit_duplicates.json").write_text(json.dumps(pairs, indent=2), encoding="utf-8")
    print(f"{len(items)} images, {len(pairs)} suspicious pairs (dist <= {args.max_dist})")
    for p in pairs:
        print(f"  {p['dist']:2d}  {p['a']}  <->  {p['b']}")

    if pairs:  # side-by-side sheet for visual confirmation
        rows = pairs[:20]
        sheet = Image.new("RGB", (2 * 300, len(rows) * 220), "white")
        draw = ImageDraw.Draw(sheet)
        for i, p in enumerate(rows):
            for j, key in enumerate(("a", "b")):
                im = load_rgb(DATA / p[key])
                im.thumbnail((290, 190))
                sheet.paste(im, (j * 300 + 5, i * 220 + 25))
                draw.text((j * 300 + 5, i * 220 + 5), f"d={p['dist']} {Path(p[key]).name[:40]}", fill="red")
        sheet.save(AI_OUT / "audit_duplicates.jpg", quality=85)
        print("sheet:", AI_OUT / "audit_duplicates.jpg")


if __name__ == "__main__":
    main()
