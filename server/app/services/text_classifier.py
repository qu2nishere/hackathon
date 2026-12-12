import json
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

import numpy as np

from app.config import Settings
from app.services.preprocess import clean_text

log = logging.getLogger("scamshield.model")


@dataclass
class TextResult:
    scam_probability: float
    category: str
    category_confidence: float


class Backend(Protocol):
    def predict(self, cleaned: str) -> TextResult: ...


def _softmax(x: np.ndarray) -> np.ndarray:
    e = np.exp(x - x.max())
    return e / e.sum()


class OnnxBackend:
    def __init__(self, model_dir: Path, max_len: int):
        import onnxruntime as ort
        from transformers import AutoTokenizer

        self.tokenizer = AutoTokenizer.from_pretrained(model_dir)
        onnx_file = model_dir / "model.int8.onnx"
        if not onnx_file.exists():
            onnx_file = model_dir / "model.onnx"
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 2
        self.session = ort.InferenceSession(str(onnx_file), opts, providers=["CPUExecutionProvider"])
        self.input_names = {i.name for i in self.session.get_inputs()}
        labels_file = model_dir / "labels.json"
        self.labels = json.loads(labels_file.read_text()) if labels_file.exists() else {}
        self.max_len = max_len

    def predict(self, cleaned: str) -> TextResult:
        enc = self.tokenizer(cleaned, truncation=True, max_length=self.max_len, return_tensors="np")
        feeds = {k: v.astype(np.int64) for k, v in enc.items() if k in self.input_names}
        outputs = self.session.run(None, feeds)
        scam = float(_softmax(outputs[0][0])[1])
        category, conf = ("none", 1 - scam)
        cat_labels = self.labels.get("category", [])
        if len(outputs) > 1 and cat_labels:  # model 2 đầu (P1)
            pc = _softmax(outputs[1][0])
            i = int(pc.argmax())
            category, conf = cat_labels[i], float(pc[i])
        elif scam >= 0.5:
            category, conf = "other_scam", 0.0  # để fusion lấy category từ luật
        return TextResult(scam, category, conf)


class BaselineBackend:
    def __init__(self, path: Path):
        import joblib

        self.pipe = joblib.load(path)

    def predict(self, cleaned: str) -> TextResult:
        scam = float(self.pipe.predict_proba([cleaned])[0][1])
        return TextResult(scam, "other_scam" if scam >= 0.5 else "none", 0.0)


class TextClassifier:
    def __init__(self, backend: Backend | None, version: str, segment: bool):
        self.backend, self.version, self.segment = backend, version, segment

    @property
    def ready(self) -> bool:
        return self.backend is not None

    @classmethod
    def load(cls, settings: Settings) -> "TextClassifier":
        model_dir = Path(settings.model_dir)
        try:
            if settings.hf_model_repo:
                from huggingface_hub import snapshot_download

                snapshot_download(
                    settings.hf_model_repo,
                    local_dir=model_dir,
                    token=settings.hf_token or None,
                )
            if (model_dir / "model.onnx").exists() or (model_dir / "model.int8.onnx").exists():
                cfg_file = model_dir / "preprocess_config.json"
                cfg = json.loads(cfg_file.read_text()) if cfg_file.exists() else {}
                version_file = model_dir / "model_version.txt"
                version = version_file.read_text().strip() if version_file.exists() else "onnx-unknown"
                log.info("loaded onnx model version=%s", version)
                return cls(OnnxBackend(model_dir, settings.max_seq_len), version, bool(cfg.get("segment")))
        except Exception:
            log.exception("onnx_load_failed — fallback to baseline")
        baseline = Path(settings.baseline_path)
        if baseline.exists():
            log.info("loaded baseline model")
            return cls(BaselineBackend(baseline), "tfidf-baseline-v1", False)
        log.warning("no text model available")
        return cls(None, "none", False)

    def predict(self, text: str) -> TextResult:
        if not self.backend or not text.strip():
            return TextResult(0.0, "none", 0.0)
        return self.backend.predict(clean_text(text, segment=self.segment))
