"""OCR for images inside messages: CRAFT (EasyOCR) finds text regions, VietOCR reads them.

Spec: document/ocr.md. Engine order: VietOCR + CRAFT -> full EasyOCR (fallback) -> OCR disabled.
VietOCR weights are downloaded beforehand into OCR_MODEL_DIR (scripts/download_vietocr.py); the server
never calls vocr.vn at runtime. Recognized text must never be logged or cached."""

import asyncio
import logging
import math
import os
import threading
import time
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from fastapi.concurrency import run_in_threadpool
from PIL import Image

from app.config import Settings
from app.services.preprocess import clean_ocr_text

log = logging.getLogger("scamshield.ocr")

UPSCALE_BELOW = 480  # px, short side: tiny images are doubled before detection
BOX_PADDING = 2  # px around each region so Vietnamese marks above/below letters are not cut
MIN_TILT_DEG = 2.0  # photos of a phone screen: straighten the image when its text is tilted more than this
MAX_TILT_DEG = 60.0
SOFT_DEADLINE = 0.8  # share of OCR_TIMEOUT_S after which we stop and return the lines read so far

# VietOCR input geometry: every crop is resized to 32 px height and at most 512 px width.
LINE_HEIGHT = 32
MAX_WIDTH = 512
WIDTH_STEP = 64  # crops are padded to a multiple of this so that similar widths share a batch
SPLIT_WIDTH = 512  # regions wider than this (at 32 px height) are cut in two
MAX_BATCH = 16
MAX_THREADS = 4
SOS, EOS = 1, 2


@dataclass
class Box:
    x0: int
    x1: int
    y0: int
    y1: int

    @property
    def cy(self) -> float:
        return (self.y0 + self.y1) / 2

    @property
    def h(self) -> int:
        return self.y1 - self.y0

    @property
    def w(self) -> int:
        return self.x1 - self.x0


def group_lines(boxes: list[Box]) -> list[list[Box]]:
    """Group regions on the same text line (CRAFT often splits a line), ordered left to right."""
    lines: list[list[Box]] = []
    for b in sorted(boxes, key=lambda b: (b.cy, b.x0)):
        if lines:
            last = lines[-1]
            ref = sum(x.cy for x in last) / len(last)
            ref_h = max(x.h for x in last)
            if abs(b.cy - ref) <= 0.5 * max(ref_h, b.h):
                last.append(b)
                continue
        lines.append([b])
    return [sorted(line, key=lambda b: b.x0) for line in lines]


def _quads(horizontal, free) -> list[np.ndarray]:
    """Detector output -> 4x2 corner arrays (top-left, top-right, bottom-right, bottom-left)."""
    out = [np.array([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], float) for x0, x1, y0, y1 in horizontal]
    return out + [np.array(poly, float) for poly in free]


def _tilt(quads: list[np.ndarray]) -> float:
    """Dominant text angle in degrees: median of the top edges, weighted by their length."""
    if not quads:
        return 0.0
    edges = np.array([q[1] - q[0] for q in quads])
    angles = np.degrees(np.arctan2(edges[:, 1], edges[:, 0]))
    weights = np.hypot(edges[:, 0], edges[:, 1])
    order = np.argsort(angles)
    cumulative = np.cumsum(weights[order])
    return float(angles[order][np.searchsorted(cumulative, cumulative[-1] / 2)])


def _to_boxes(quads: list[np.ndarray], width: int, height: int) -> list[Box]:
    out: list[Box] = []
    for q in quads:
        (x0, y0), (x1, y1) = q.min(axis=0), q.max(axis=0)
        if x1 > x0 and y1 > y0:
            out.append(Box(max(0, int(x0) - BOX_PADDING), min(width, int(x1) + BOX_PADDING),
                           max(0, int(y0) - BOX_PADDING), min(height, int(y1) + BOX_PADDING)))
    return [b for b in out if b.x1 > b.x0 and b.y1 > b.y0]


def split_wide(arr: np.ndarray, box: Box) -> list[Box]:
    """Cut regions wider than VietOCR's input at the emptiest column, so long lines are not squeezed."""
    if box.w * LINE_HEIGHT <= SPLIT_WIDTH * box.h:
        return [box]
    crop = arr[box.y0:box.y1, box.x0:box.x1].mean(axis=2)
    ink = crop.std(axis=0)
    gap = max(3, round(box.h * 0.2))  # about the width of a space
    ink = np.convolve(ink, np.ones(gap) / gap, mode="same")
    lo, hi = box.w // 3, box.w - box.w // 3
    cut = box.x0 + lo + int(np.argmin(ink[lo:hi]))
    left, right = Box(box.x0, cut, box.y0, box.y1), Box(cut, box.x1, box.y0, box.y1)
    return split_wide(arr, left) + split_wide(arr, right)


def _fit(crop: Image.Image, width: int) -> np.ndarray:
    """Resize to the model height, then repeat the last column up to `width` (keeps letter shapes)."""
    w = min(width, max(LINE_HEIGHT // 2, math.ceil(LINE_HEIGHT * crop.width / crop.height)))
    arr = np.asarray(crop.convert("RGB").resize((w, LINE_HEIGHT), Image.LANCZOS), dtype=np.float32)
    return np.pad(arr, ((0, 0), (0, width - w), (0, 0)), mode="edge")


class VietOcrRecognizer:
    """Batched greedy decoding for VietOCR `vgg_transformer`.

    `Predictor.predict` re-runs the decoder over the whole prefix for every character and keeps going up
    to 128 steps on noise. Here each step only computes the newest character, finished crops leave the
    batch, and crops that never produce an end token are treated as noise."""

    def __init__(self, config_file: Path, weights: Path):
        import torch
        from vietocr.tool.config import Cfg
        from vietocr.tool.predictor import Predictor

        cfg = Cfg.load_config_from_file(str(config_file))  # load_config_from_name would call vocr.vn
        cfg["weights"] = str(weights)
        cfg["device"] = "cpu"
        cfg["cnn"]["pretrained"] = False
        cfg["predictor"]["beamsearch"] = False
        self._predictor = Predictor(cfg)
        self._predictor.model.eval()
        # VietOCR decodes in many tiny steps: more threads than this only add overhead (16 is 5x slower)
        torch.set_num_threads(min(MAX_THREADS, os.cpu_count() or 1))
        self._torch = torch
        self._fast = cfg["seq_modeling"] == "transformer"

    def read(self, crops: list[Image.Image], deadline: float = math.inf) -> list[tuple[str, float]]:
        """(text, confidence) per crop; crops not reached before `deadline` come back as ("", 0.0)."""
        out: list[tuple[str, float]] = [("", 0.0)] * len(crops)
        buckets: dict[int, list[int]] = defaultdict(list)
        for i, crop in enumerate(crops):
            width = math.ceil(LINE_HEIGHT * crop.width / crop.height / WIDTH_STEP) * WIDTH_STEP
            buckets[min(max(width, LINE_HEIGHT), MAX_WIDTH)].append(i)
        for width, idx in sorted(buckets.items(), reverse=True):  # longest text first if time runs out
            for start in range(0, len(idx), MAX_BATCH):
                if time.monotonic() > deadline:
                    return out
                chunk = idx[start:start + MAX_BATCH]
                if self._fast:
                    results = self._decode([crops[i] for i in chunk], width)
                else:
                    results = list(zip(*self._predictor.predict_batch([crops[i] for i in chunk],
                                                                      return_prob=True), strict=True))
                for i, result in zip(chunk, results, strict=True):
                    out[i] = result
        return out

    def _decode(self, crops: list[Image.Image], width: int) -> list[tuple[str, float]]:
        torch, model = self._torch, self._predictor.model
        lt = model.transformer
        batch = np.stack([_fit(c, width) for c in crops])
        tokens: list[list[int]] = [[] for _ in crops]
        probs: list[list[float]] = [[] for _ in crops]
        done = [False] * len(crops)
        with torch.inference_mode():
            memory = lt.forward_encoder(model.cnn(torch.from_numpy(batch.transpose(0, 3, 1, 2) / 255)))
            layers = lt.transformer.decoder.layers
            cache: list = [None] * len(layers)
            active = list(range(len(crops)))
            last = torch.full((1, len(crops)), SOS)
            for step in range(width // 5 + 8):  # no readable character is narrower than 5 px
                x = lt.embed_tgt(last) * math.sqrt(lt.d_model) + lt.pos_enc.pe[step]
                for n, layer in enumerate(layers):  # post-norm layers, newest position only
                    cache[n] = x if cache[n] is None else torch.cat([cache[n], x])
                    x = layer.norm1(x + layer.self_attn(x, cache[n], cache[n], need_weights=False)[0])
                    x = layer.norm2(x + layer.multihead_attn(x, memory, memory, need_weights=False)[0])
                    x = layer.norm3(x + layer.linear2(layer.activation(layer.linear1(x))))
                prob, token = lt.fc(lt.transformer.decoder.norm(x))[0].softmax(-1).max(-1)
                keep = []
                for pos, (i, t, p) in enumerate(zip(active, token.tolist(), prob.tolist(), strict=True)):
                    if t == EOS:
                        done[i] = True
                        continue
                    keep.append(pos)
                    if t > 3:  # skip special tokens
                        tokens[i].append(t)
                        probs[i].append(p)
                if not keep:
                    break
                if len(keep) < len(active):
                    active = [active[p] for p in keep]
                    token, memory = token[keep], memory[:, keep]
                    cache = [c[:, keep] for c in cache]
                last = token.unsqueeze(0)
        return [(self._predictor.vocab.decode([SOS, *t, EOS]), sum(p) / len(p)) if ok and p else ("", 0.0)
                for t, p, ok in zip(tokens, probs, done, strict=True)]


class OcrEngine:
    def __init__(self, settings: Settings):
        self.enabled = settings.ocr_enabled
        self.min_confidence = settings.ocr_min_confidence
        self.timeout_s = settings.ocr_timeout_s
        self.model_dir = Path(settings.ocr_model_dir)
        self.canvas_size = settings.ocr_canvas_size
        self._detector = None  # easyocr.Reader (detection only, or the full reader as fallback)
        self._recognizer: VietOcrRecognizer | None = None
        self._kind: str | None = None
        self._load_lock = threading.Lock()
        self._run_lock = threading.Lock()  # one image at a time: each one already uses every CPU core
        self._queue = asyncio.Lock()
        if self.enabled and not settings.ocr_lazy:
            self._load()

    @property
    def loaded(self) -> bool:
        return self._detector is not None

    @property
    def kind(self) -> str | None:
        return self._kind

    def _load(self) -> None:
        with self._load_lock:
            if self._detector is not None or not self.enabled:
                return
            try:
                self._load_vietocr()
                self._kind = "vietocr"
                log.info("ocr=vietocr+craft")
                return
            except Exception as e:
                log.warning("vietocr_unavailable error=%s", type(e).__name__)
            try:
                import easyocr

                self._detector = easyocr.Reader(["vi", "en"], gpu=False, verbose=False)
                self._recognizer, self._kind = None, "easyocr"
                log.info("ocr=easyocr (fallback)")
            except Exception as e:
                log.warning("no_ocr_engine error=%s — OCR disabled", type(e).__name__)
                self.enabled = False

    def _load_vietocr(self) -> None:
        cfg_file, weights = self.model_dir / "config.yml", self.model_dir / "weights.pth"
        if not cfg_file.exists() or not weights.exists():
            raise FileNotFoundError("missing VietOCR files, run scripts/download_vietocr.py")
        import easyocr
        import torch

        self._recognizer = VietOcrRecognizer(cfg_file, weights)
        reader = easyocr.Reader(["vi"], gpu=False, recognizer=False, verbose=False)
        reader.detector = reader.detector.to(memory_format=torch.channels_last)  # ~15% faster on CPU
        self._detector = reader

    @staticmethod
    def _prepare(img: Image.Image) -> Image.Image:
        img = img.convert("RGB")
        if min(img.size) < UPSCALE_BELOW:
            img = img.resize((img.width * 2, img.height * 2), Image.LANCZOS)
        return img

    def _detect(self, arr: np.ndarray) -> list[np.ndarray]:
        horizontal, free = self._detector.detect(arr, canvas_size=self.canvas_size)
        return _quads(horizontal[0] if horizontal else [], free[0] if free else [])

    def read_lines(self, img: Image.Image, deadline: float = math.inf) -> list[tuple[str, float]]:
        """Text lines from top to bottom, each with the lowest confidence of its regions."""
        if not self.enabled:
            return []
        self._load()
        if self._detector is None:
            return []
        img = self._prepare(img)
        if self._kind == "easyocr":
            found = self._detector.readtext(np.array(img), canvas_size=self.canvas_size)
            return [(t, float(c)) for _, t, c in found if c >= self.min_confidence]

        arr = np.array(img)
        quads = self._detect(arr)
        angle = _tilt(quads)
        if MIN_TILT_DEG <= abs(angle) <= MAX_TILT_DEG:
            img = img.rotate(angle, resample=Image.BICUBIC, expand=True)
            arr = np.array(img)
            quads = self._detect(arr)
        lines = [[part for box in line for part in split_wide(arr, box)]
                 for line in group_lines(_to_boxes(quads, img.width, img.height))]
        results = iter(self._recognizer.read(
            [img.crop((b.x0, b.y0, b.x1, b.y1)) for line in lines for b in line], deadline))
        out: list[tuple[str, float]] = []
        for line in lines:
            kept = [(t.strip(), p) for t, p in (next(results) for _ in line)
                    if t.strip() and p >= self.min_confidence]
            if kept:
                out.append((" ".join(t for t, _ in kept), min(p for _, p in kept)))
        return out

    def read_sync(self, img: Image.Image) -> str:
        try:
            with self._run_lock:
                deadline = time.monotonic() + self.timeout_s * SOFT_DEADLINE
                return clean_ocr_text([t for t, _ in self.read_lines(img, deadline)])
        except Exception as e:
            log.warning("ocr_error error=%s", type(e).__name__)  # never log the content
            return ""

    async def read(self, img: Image.Image) -> str:
        if not self.enabled:
            return ""
        await run_in_threadpool(self._load)  # the first load takes seconds and must not eat the timeout
        async with self._queue:
            try:
                return await asyncio.wait_for(run_in_threadpool(self.read_sync, img), timeout=self.timeout_s)
            except TimeoutError:
                log.warning("ocr_timeout timeout_s=%s", self.timeout_s)
                return ""
