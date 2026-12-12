import logging
import threading

import numpy as np
from fastapi.concurrency import run_in_threadpool
from PIL import Image

from app.config import Settings

log = logging.getLogger("scamshield.ocr")


def _paddle_text(engine, arr: np.ndarray) -> str:
    # VERIFY: API PaddleOCR thay đổi giữa 2.x (ocr) và 3.x (predict)
    if hasattr(engine, "predict"):
        try:
            texts: list[str] = []
            for r in engine.predict(arr):
                texts.extend(r["rec_texts"])
            return " ".join(texts)
        except (KeyError, TypeError):
            pass
    result = engine.ocr(arr)
    return " ".join(line[1][0] for page in (result or []) for line in (page or []))


class OcrEngine:
    def __init__(self, settings: Settings):
        self.enabled = settings.ocr_enabled
        self._engine = None
        self._kind: str | None = None
        self._lock = threading.Lock()
        if self.enabled and not settings.ocr_lazy:
            self._load()

    @property
    def loaded(self) -> bool:
        return self._engine is not None

    def _load(self) -> None:
        with self._lock:
            if self._engine is not None or not self.enabled:
                return
            try:
                from paddleocr import PaddleOCR

                self._engine, self._kind = PaddleOCR(lang="vi"), "paddle"
                log.info("ocr=paddle")
                return
            except Exception:
                log.warning("paddleocr_unavailable")
            try:
                import easyocr

                self._engine, self._kind = easyocr.Reader(["vi", "en"], gpu=False), "easyocr"
                log.info("ocr=easyocr")
            except Exception:
                log.warning("no_ocr_engine — OCR disabled")
                self.enabled = False

    def read_sync(self, img: Image.Image) -> str:
        if not self.enabled:
            return ""
        self._load()
        if self._engine is None:
            return ""
        arr = np.array(img.convert("RGB"))
        if self._kind == "paddle":
            return _paddle_text(self._engine, arr[:, :, ::-1])  # Paddle dùng BGR
        return " ".join(text for _, text, conf in self._engine.readtext(arr) if conf >= 0.3)

    async def read(self, img: Image.Image) -> str:
        return await run_in_threadpool(self.read_sync, img)
