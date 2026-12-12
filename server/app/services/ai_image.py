"""AI-generated image detector: frozen CLIP ViT-B/16 image encoder + logistic probe, one ONNX file.

Files (Hugging Face repo HF_MODEL_REPO, folder ai_image/): ai_image.onnx (input `pixel_values` float32
(B,3,224,224), output `p_ai` (B,) in [0,1]) and ai_image_meta.json (threshold, backbone). A secondary signal
only: an AI-made picture is not a scam by itself. The model is reloaded when its file changes on disk
(the model auto-updater writes new files into MODEL_DIR). Spec: document/model-sync.md, ai_image/README.md."""

import json
import logging
import threading
from pathlib import Path

import numpy as np
from PIL import Image

from app.config import Settings
from app.schemas import AiImageResult

log = logging.getLogger("scamshield.ai_image")

ONNX_NAME, META_NAME = "ai_image.onnx", "ai_image_meta.json"
# MUST match training/scripts/ai_image_common.py: CLIP_MEAN, CLIP_STD, INPUT_SIZE, clip_preprocess
CLIP_MEAN = np.array([0.48145466, 0.4578275, 0.40821073], dtype=np.float32)
CLIP_STD = np.array([0.26862954, 0.26130258, 0.27577711], dtype=np.float32)
INPUT_SIZE = 224
DEFAULT_THRESHOLD = 0.711


def clip_preprocess(img: Image.Image) -> np.ndarray:
    """Shortest side -> 224 (bicubic, int truncation like CLIPImageProcessor), center crop, normalize.
    Returns float32 (3, 224, 224)."""
    img = img.convert("RGB")
    w, h = img.size
    nw, nh = (INPUT_SIZE, int(INPUT_SIZE * h / w)) if w <= h else (int(INPUT_SIZE * w / h), INPUT_SIZE)
    img = img.resize((nw, nh), Image.BICUBIC)
    left, top = (nw - INPUT_SIZE) // 2, (nh - INPUT_SIZE) // 2
    img = img.crop((left, top, left + INPUT_SIZE, top + INPUT_SIZE))
    arr = np.asarray(img, dtype=np.float32) / 255.0
    arr = (arr - CLIP_MEAN) / CLIP_STD
    return np.ascontiguousarray(arr.transpose(2, 0, 1))


class AiImageDetector:
    def __init__(self, settings: Settings):
        self.enabled = settings.ai_image_enabled
        self.model_dir = Path(settings.model_dir)
        self.threshold_override = settings.ai_image_threshold
        self._session = None
        self._input = "pixel_values"
        self._loaded_key: tuple[str, float] | None = None
        self.threshold = DEFAULT_THRESHOLD
        self.version: str | None = None
        self._lock = threading.Lock()

    def _find(self) -> Path | None:
        # HF repo layout (ai_image/ai_image.onnx) first, then the training output (models/ai_image.onnx)
        for path in (self.model_dir / "ai_image" / ONNX_NAME, self.model_dir / ONNX_NAME):
            if path.exists():
                return path
        return None

    def _ensure(self) -> bool:
        """Load the model, or reload it when the file on disk changed. Cheap when nothing changed."""
        if not self.enabled:
            return False
        path = self._find()
        if path is None:
            return self._session is not None
        key = (str(path), path.stat().st_mtime)
        if key == self._loaded_key:
            return True
        with self._lock:
            if key == self._loaded_key:
                return True
            try:
                import onnxruntime as ort

                opts = ort.SessionOptions()
                opts.intra_op_num_threads = 2
                session = ort.InferenceSession(str(path), opts, providers=["CPUExecutionProvider"])
                meta_file = path.parent / META_NAME
                meta = json.loads(meta_file.read_text(encoding="utf-8")) if meta_file.exists() else {}
            except Exception:
                log.exception("ai_image_load_failed file=%s", path.name)
                return self._session is not None  # keep the previous model if there was one
            self._session, self._loaded_key = session, key
            self._input = session.get_inputs()[0].name
            self.threshold = self.threshold_override or float(meta.get("threshold", DEFAULT_THRESHOLD))
            self.version = str(meta.get("model_version") or f"clip-aigen-{meta.get('backbone', 'unknown')}")
            log.info("loaded ai_image model version=%s threshold=%.3f", self.version, self.threshold)
            return True

    def preload(self) -> None:
        self._ensure()

    @property
    def loaded(self) -> bool:
        return self._session is not None

    def predict(self, img: Image.Image) -> AiImageResult | None:
        """Blocking (run it in a thread). None when the detector is unavailable or fails."""
        if not self._ensure():
            return None
        try:
            batch = clip_preprocess(img)[None, ...]
            p = float(np.asarray(self._session.run(None, {self._input: batch})[0]).reshape(-1)[0])
        except Exception as e:
            log.warning("ai_image_error error=%s", type(e).__name__)  # never log the image
            return None
        p = min(1.0, max(0.0, p))
        return AiImageResult(probability=round(p, 3), is_ai=p >= self.threshold,
                             threshold=round(self.threshold, 3), model_version=self.version or "unknown")
