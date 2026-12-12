"""Shared helpers for the AI-generated image detector (CLIP + linear probe).

The same `clip_preprocess` is used for training AND must be mirrored by the server, so that the
ONNX model sees identical tensors in both places (no CLIPProcessor dependency at serve time).
"""

from __future__ import annotations

import io
import random

import numpy as np
from _paths import DATA, OUTPUTS, SERVER_MODELS
from PIL import Image, ImageOps

AI_DATA = DATA / "raw" / "ai_image"
AI_IMAGES = AI_DATA / "images"
MANIFEST = AI_DATA / "manifest.jsonl"
AI_OUT = OUTPUTS / "ai_image"
ONNX_PATH = SERVER_MODELS / "ai_image.onnx"
ONNX_INT8_PATH = SERVER_MODELS / "ai_image.int8.onnx"
META_PATH = SERVER_MODELS / "ai_image_meta.json"

CLIP_MEAN = np.array([0.48145466, 0.4578275, 0.40821073], dtype=np.float32)
CLIP_STD = np.array([0.26862954, 0.26130258, 0.27577711], dtype=np.float32)
INPUT_SIZE = 224

# Mirrors extension/src/content/extract/images.ts (document.md 6.8)
EXT_MAX_EDGE = 1280
EXT_QUALITIES = (80, 65, 50)


def load_rgb(path) -> Image.Image:
    """Open an image upright (apply EXIF orientation, as browsers do before the extension sees it) and as RGB."""
    with Image.open(path) as im:
        return ImageOps.exif_transpose(im).convert("RGB")


def _jpeg(img: Image.Image, quality: int) -> Image.Image:
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=quality)
    buf.seek(0)
    return Image.open(buf).convert("RGB")


def _cap_edge(img: Image.Image, max_edge: int) -> Image.Image:
    scale = min(1.0, max_edge / max(img.size))
    if scale >= 1.0:
        return img
    size = (max(1, round(img.width * scale)), max(1, round(img.height * scale)))
    return img.resize(size, Image.BILINEAR)


def chat_degrade(img: Image.Image, rng: random.Random) -> Image.Image:
    """Random degradation mimicking platform recompression + the extension pipeline.

    Applied to BOTH classes so the probe cannot learn "PNG = fake, JPEG = real".
    """
    img = img.convert("RGB")
    if rng.random() < 0.7:  # platform recompression, unknown quality
        img = _jpeg(img, rng.randint(70, 95))
    img = _cap_edge(img, rng.choice([EXT_MAX_EDGE, EXT_MAX_EDGE, 1024, 720, 512]))
    return _jpeg(img, rng.choice([EXT_QUALITIES[0], EXT_QUALITIES[0], EXT_QUALITIES[1], EXT_QUALITIES[2]]))


def fixed_jpeg(img: Image.Image, quality: int) -> Image.Image:
    """Deterministic degradation for robustness curves: extension edge cap + one JPEG quality."""
    return _jpeg(_cap_edge(img.convert("RGB"), EXT_MAX_EDGE), quality)


def clip_preprocess(img: Image.Image) -> np.ndarray:
    """CLIP preprocessing with Pillow + numpy: shortest side -> 224 (bicubic), center crop, normalize.

    Returns float32 array of shape (3, 224, 224).
    """
    img = img.convert("RGB")
    w, h = img.size
    # int() truncation matches transformers.CLIPImageProcessor (get_resize_output_image_size)
    nw, nh = (INPUT_SIZE, int(INPUT_SIZE * h / w)) if w <= h else (int(INPUT_SIZE * w / h), INPUT_SIZE)
    img = img.resize((nw, nh), Image.BICUBIC)
    left, top = (nw - INPUT_SIZE) // 2, (nh - INPUT_SIZE) // 2
    img = img.crop((left, top, left + INPUT_SIZE, top + INPUT_SIZE))
    arr = np.asarray(img, dtype=np.float32) / 255.0
    arr = (arr - CLIP_MEAN) / CLIP_STD
    return np.ascontiguousarray(arr.transpose(2, 0, 1))
