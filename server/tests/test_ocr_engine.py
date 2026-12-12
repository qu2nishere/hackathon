"""OcrEngine tests with a fake recognizer, so VietOCR weights are not needed.
Tests marked `craft` use the real CRAFT detector (skipped when EasyOCR is not installed)."""

import asyncio
import time
from pathlib import Path

import numpy as np
import pytest
from PIL import Image, ImageDraw, ImageFont

from app.config import Settings
from app.services.ocr import Box, OcrEngine, _tilt, group_lines, split_wide


def settings(**kw) -> Settings:
    base = {"ocr_enabled": True, "ocr_lazy": True, "ocr_min_confidence": 0.5, "ocr_timeout_s": 2.0}
    return Settings(**{**base, **kw})


class FakeDetector:
    """Always three lines; line 2 is split into two regions, like real CRAFT does."""

    def detect(self, arr, canvas_size=None):
        return [[[10, 300, 10, 60], [10, 150, 100, 140], [170, 320, 102, 142], [10, 250, 200, 240]]], [[]]


class FakeRecognizer:
    def __init__(self, outputs):
        self.outputs = outputs

    def read(self, crops, deadline=None):
        return [self.outputs[i % len(self.outputs)] for i in range(len(crops))]


def engine_with(outputs, **kw) -> OcrEngine:
    e = OcrEngine(settings(**kw))
    e._detector, e._recognizer, e._kind = FakeDetector(), FakeRecognizer(outputs), "vietocr"
    return e


IMG = Image.new("RGB", (800, 800), "white")
FONTS = ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "C:/Windows/Fonts/arial.ttf",
         "/System/Library/Fonts/Supplemental/Arial.ttf")


def test_group_lines_merges_boxes_on_same_line_left_to_right():
    lines = group_lines([Box(170, 320, 102, 142), Box(10, 300, 10, 60), Box(10, 150, 100, 140)])
    assert [[b.x0 for b in line] for line in lines] == [[10], [10, 170]]


def test_read_lines_joins_boxes_and_keeps_order():
    e = engine_with([("TUYEN CTV", 0.95), ("Thu nhap", 0.9), ("5OOK/ngay", 0.8), ("Dat coc 2OOK", 0.9)])
    assert e.read_lines(IMG) == [("TUYEN CTV", 0.95), ("Thu nhap 5OOK/ngay", 0.8), ("Dat coc 2OOK", 0.9)]


def test_low_confidence_boxes_are_dropped():
    e = engine_with([("TUYEN CTV", 0.95), ("rác", 0.2), ("5OOK/ngay", 0.8), ("mờ", 0.1)])
    assert [t for t, _ in e.read_lines(IMG)] == ["TUYEN CTV", "5OOK/ngay"]


def test_read_returns_cleaned_text():
    e = engine_with([("TUYEN CTV", 0.95), ("Thu nhap", 0.9), ("5OOK/ngay", 0.8), ("Dat coc 2OOK", 0.9)])
    assert asyncio.run(e.read(IMG)) == "TUYEN CTV. Thu nhap 500K/ngay. Dat coc 200K."


def test_error_returns_empty_string():
    class Boom:
        def read(self, *a, **k):
            raise RuntimeError("boom")

    e = engine_with([("x", 1.0)])
    e._recognizer = Boom()
    assert asyncio.run(e.read(IMG)) == ""


def test_timeout_returns_empty_string():
    class Slow:
        def read(self, *a, **k):
            time.sleep(1.5)
            return [("x", 1.0)] * 4

    e = engine_with([("x", 1.0)], ocr_timeout_s=0.3)
    e._recognizer = Slow()
    t0 = time.perf_counter()
    assert asyncio.run(e.read(IMG)) == ""
    assert time.perf_counter() - t0 < 1.0


def test_disabled_engine():
    e = OcrEngine(settings(ocr_enabled=False))
    assert asyncio.run(e.read(IMG)) == "" and e.loaded is False


def test_missing_vietocr_weights_falls_back_or_disables(tmp_path):
    e = OcrEngine(settings(ocr_model_dir=str(tmp_path)))
    e._load()
    assert e.kind in ("easyocr", None)  # no weights: VietOCR is skipped without raising


def test_small_image_is_upscaled():
    assert OcrEngine._prepare(Image.new("RGB", (300, 400))).size == (600, 800)
    assert OcrEngine._prepare(Image.new("RGB", (720, 1280))).size == (720, 1280)


def test_split_wide_cuts_long_line_at_the_gap():
    arr = np.full((20, 600, 3), 255, np.uint8)
    arr[::2, 10:290] = arr[::2, 310:590] = 0  # two inked words, gap at 290..310
    parts = split_wide(arr, Box(0, 600, 0, 20))
    assert [p.x0 for p in parts][0] == 0 and parts[-1].x1 == 600
    assert all(a.x1 == b.x0 for a, b in zip(parts, parts[1:], strict=False))
    assert 285 <= parts[0].x1 <= 315


def test_short_region_is_not_split():
    box = Box(0, 200, 0, 20)
    assert split_wide(np.zeros((20, 200, 3), np.uint8), box) == [box]


def test_tilt_follows_the_longest_text_lines():
    flat = np.array([(0, 0), (20, 0), (20, 10), (0, 10)], float)
    tilted = np.array([(0, 0), (200, 70), (195, 85), (-5, 15)], float)
    assert _tilt([flat, tilted]) == pytest.approx(19.3, abs=0.1)
    assert _tilt([]) == 0.0


def test_tilted_photo_is_straightened_and_detected_again():
    class TiltedDetector:
        shapes: list = []

        def detect(self, arr, canvas_size=None):
            self.shapes.append(arr.shape)
            if len(self.shapes) == 1:
                return [[]], [[[(100, 100), (300, 170), (295, 190), (95, 120)]]]
            return [[[100, 320, 200, 230]]], [[]]

    e = engine_with([("TUYEN CTV", 0.9)])
    e._detector = TiltedDetector()
    assert e.read_lines(IMG) == [("TUYEN CTV", 0.9)]
    assert len(e._detector.shapes) == 2 and e._detector.shapes[1][0] > IMG.height


def test_images_of_one_request_are_read_one_at_a_time():
    class Counting:
        running = peak = 0

        def read(self, crops, deadline=None):
            self.running += 1
            self.peak = max(self.peak, self.running)
            time.sleep(0.05)
            self.running -= 1
            return [("chữ", 0.9)] * len(crops)

    async def run(e):
        return await asyncio.gather(*(e.read(IMG) for _ in range(3)))

    e = engine_with([])
    e._recognizer = Counting()
    assert all(asyncio.run(run(e))) and e._recognizer.peak == 1


@pytest.mark.craft
def test_real_craft_detector_on_synthetic_poster():
    easyocr = pytest.importorskip("easyocr")
    font = next((p for p in FONTS if Path(p).exists()), None)
    if not font:
        pytest.skip("no font with Vietnamese glyphs")
    img = Image.new("RGB", (720, 760), "white")
    d = ImageDraw.Draw(img)
    rows = ["TUYỂN CỘNG TÁC VIÊN", "Làm tại nhà 2-3h/ngày", "Thu nhập 500k - 1tr/ngày",
            "Đặt cọc 200k nhận việc", "Zalo: 0901234567"]
    for i, t in enumerate(rows):
        d.text((40, 40 + i * 140), t, fill="black", font=ImageFont.truetype(font, 40))
    e = OcrEngine(settings(ocr_timeout_s=60))
    e._detector = easyocr.Reader(["vi"], gpu=False, recognizer=False, verbose=False)
    e._recognizer, e._kind = FakeRecognizer([("chữ", 0.9)]), "vietocr"
    lines = e.read_lines(img)
    assert len(lines) == len(rows)  # one output line per poster line even if CRAFT splits it
