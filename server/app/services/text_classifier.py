"""Text model: ONNX (viSoBERT/PhoBERT) or TF-IDF baseline, loaded from MODEL_DIR.

Download (Hugging Face Hub) and loading are separate steps: a failed download never stops the server from
loading the files already on disk. Spec: document/model-sync.md."""

import json
import logging
import warnings
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol

import numpy as np

from app.config import Settings
from app.services.preprocess import PREPROCESS_VERSION, clean_text

log = logging.getLogger("scamshield.model")

# File names written by training/scripts/export_onnx.py (model.onnx = INT8). Uploads do not always follow it,
# so the precision used in labels is read from the file itself (detect_precision).
FP32_FILE = "model_fp32.onnx"
INT8_FILES = ("model.int8.onnx", "model.onnx")
# Operators that onnxruntime quantize_dynamic / static quantization put into the graph.
QUANT_OPS = (b"MatMulInteger", b"DynamicQuantizeLinear", b"QLinearMatMul", b"QuantizeLinear")
MANIFEST_FILE = "manifest.json"
LOOSE_FILES = (("model_version", "model_version.txt"), ("preprocess_version", "preprocess_version.txt"))
Manifest = dict[str, Any]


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
    def __init__(self, model_dir: Path, onnx_file: Path, max_len: int):
        import onnxruntime as ort
        from transformers import AutoTokenizer

        self.tokenizer = AutoTokenizer.from_pretrained(model_dir)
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

        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            self.pipe = joblib.load(path)
        for w in caught:
            if type(w.message).__name__ == "InconsistentVersionWarning":
                log.warning("model_mismatch baseline was saved with another scikit-learn version: %s",
                            w.message)

    def predict(self, cleaned: str) -> TextResult:
        scam = float(self.pipe.predict_proba([cleaned])[0][1])
        return TextResult(scam, "other_scam" if scam >= 0.5 else "none", 0.0)


class EnsembleBackend:
    """Soft voting: w_onnx * p_onnx + (1 - w_onnx) * p_baseline."""

    def __init__(self, onnx: Backend, baseline: Backend, w_onnx: float):
        self.onnx, self.baseline, self.w_onnx = onnx, baseline, w_onnx

    def predict(self, cleaned: str) -> TextResult:
        a, b = self.onnx.predict(cleaned), self.baseline.predict(cleaned)
        scam = self.w_onnx * a.scam_probability + (1 - self.w_onnx) * b.scam_probability
        if scam < 0.5:
            return TextResult(scam, "none", 1 - scam)
        if a.category != "none":
            return TextResult(scam, a.category, a.category_confidence)
        return TextResult(scam, "other_scam", 0.0)  # only the average says scam: let fusion use the rules


# ---------------------------------------------------------------- Hugging Face Hub

def download_model(repo: str, model_dir: str | Path, revision: str = "", token: str = "",
                   include_fp32: bool = False) -> Path:
    """Download (or update) one model version from the Hub into model_dir. Only changed files are fetched.
    Raises on failure; the caller decides whether that is fatal."""
    from huggingface_hub import snapshot_download

    path = snapshot_download(
        repo,
        revision=revision or None,
        local_dir=model_dir,
        token=token or None,
        ignore_patterns=None if include_fp32 else [FP32_FILE],
    )
    return Path(path)


def local_commit(model_dir: Path) -> str | None:
    """Commit of the most recent download into model_dir. huggingface_hub writes one .metadata file per
    downloaded file (lines: commit, etag, timestamp); a file that did not change keeps its older commit."""
    newest: tuple[float, str] | None = None
    for meta in (model_dir / ".cache" / "huggingface" / "download").glob("*.metadata"):
        try:
            commit, _etag, stamp = meta.read_text(encoding="utf-8").splitlines()[:3]
            entry = (float(stamp), commit.strip())
        except (OSError, ValueError):
            continue
        if newest is None or entry > newest:
            newest = entry
    return newest[1] if newest else None


def remote_commit(repo: str, revision: str = "", token: str = "") -> str:
    """Commit that a tag/branch points to on the Hub right now (one small API call)."""
    from huggingface_hub import HfApi

    return HfApi(token=token or None).model_info(repo, revision=revision or None).sha


# ---------------------------------------------------------------- manifest

def _read_text(path: Path) -> str | None:
    try:
        return path.read_text(encoding="utf-8").strip() or None
    except OSError:
        return None


def read_manifest(model_dir: Path) -> Manifest:
    """manifest.json (written by training/scripts/publish_model.py). Older uploads without a manifest:
    fall back to model_version.txt, preprocess_version.txt and metrics_baseline.json."""
    manifest: Manifest = {}
    raw = _read_text(model_dir / MANIFEST_FILE)
    if raw:
        try:
            loaded = json.loads(raw)
            manifest = loaded if isinstance(loaded, dict) else {}
        except ValueError:
            log.warning("manifest_invalid file=%s", MANIFEST_FILE)
    for key, fname in LOOSE_FILES:
        if key not in manifest and (value := _read_text(model_dir / fname)):
            manifest[key] = value
    if "sklearn_version" not in manifest and (raw := _read_text(model_dir / "metrics_baseline.json")):
        try:
            value = json.loads(raw).get("sklearn_version")
            if value:
                manifest["sklearn_version"] = str(value)
        except (ValueError, AttributeError):
            pass
    return manifest


def _minor(version: str) -> str:
    return ".".join(version.split(".")[:2])


def check_manifest(manifest: Manifest, backend: str) -> list[str]:
    """Return (and log) every mismatch between the model files and this server."""
    problems: list[str] = []
    pv = manifest.get("preprocess_version")
    if pv is not None and str(pv) != PREPROCESS_VERSION:
        problems.append(f"preprocess_version model={pv} server={PREPROCESS_VERSION}: retrain the model")
    if backend == "baseline" and (sv := manifest.get("sklearn_version")):
        try:
            import sklearn

            if _minor(str(sv)) != _minor(sklearn.__version__):
                problems.append(f"sklearn_version model={sv} server={sklearn.__version__}")
        except ImportError:
            problems.append("scikit-learn is not installed")
    for p in problems:
        log.warning("model_mismatch %s", p)
    return problems


def version_label(version: str, precision: str) -> str:
    """'visobert-scam-v1.0-fp32' + int8 -> 'visobert-scam-v1.0-int8': the label follows the file loaded."""
    for suffix in ("-fp32", "-int8"):
        if version.endswith(suffix):
            version = version[: -len(suffix)]
            break
    return f"{version}-{precision}"


def detect_precision(path: Path, chunk: int = 8 * 1024 * 1024) -> str:
    """'int8' if the ONNX graph contains quantization operators, else 'fp32'. Reads the file in chunks."""
    tail = b""
    overlap = max(len(op) for op in QUANT_OPS)
    try:
        with path.open("rb") as f:
            while block := f.read(chunk):
                data = tail + block
                if any(op in data for op in QUANT_OPS):
                    return "int8"
                tail = data[-overlap:]
    except OSError:
        pass
    return "fp32"


def pick_onnx_file(model_dir: Path, precision: str) -> tuple[Path, str] | None:
    """Pick the ONNX file for ONNX_PRECISION and return it with the precision it really has."""
    names = [FP32_FILE, *INT8_FILES] if precision == "fp32" else [*INT8_FILES, FP32_FILE]
    found = [(model_dir / n, detect_precision(model_dir / n)) for n in names if (model_dir / n).exists()]
    if not found:
        return None
    path, kind = next(((p, k) for p, k in found if k == precision), found[0])
    if kind != precision:
        log.warning("onnx_precision=%s but no %s model in %s, using %s (%s)",
                    precision, precision, model_dir, path.name, kind)
    return path, kind


# ---------------------------------------------------------------- classifier

class TextClassifier:
    def __init__(self, backend: Backend | None, version: str, segment: bool):
        self.backend, self.version, self.segment = backend, version, segment

    @property
    def ready(self) -> bool:
        return self.backend is not None

    @classmethod
    def load(cls, settings: Settings) -> "TextClassifier":
        model_dir = Path(settings.model_dir)
        if settings.hf_model_repo and settings.hf_download_on_start:
            try:
                download_model(settings.hf_model_repo, model_dir, settings.hf_model_revision,
                               settings.hf_token, include_fp32=settings.onnx_precision == "fp32")
                log.info("hf_download_ok repo=%s revision=%s", settings.hf_model_repo,
                         settings.hf_model_revision or "main")
            except Exception as e:  # network, auth, unknown tag: keep going with what is on disk
                log.warning("hf_download_failed error=%s, using files already in %s",
                            type(e).__name__, model_dir)

        manifest = read_manifest(model_dir)
        if settings.model_backend == "ensemble":
            return cls._load_ensemble(settings, model_dir, manifest)
        loaders = {"onnx": cls._load_onnx, "baseline": cls._load_baseline}
        order = ["baseline", "onnx"] if settings.model_backend == "baseline" else ["onnx", "baseline"]
        for i, name in enumerate(order):
            clf = loaders[name](settings, model_dir, manifest)
            if clf:
                if i and settings.model_backend != "auto":
                    log.warning("model_backend=%s unavailable, fell back to %s", settings.model_backend, name)
                return clf
        log.warning("no text model available")
        return cls(None, "none", False)

    @classmethod
    def _load_ensemble(cls, settings: Settings, model_dir: Path, manifest: Manifest) -> "TextClassifier":
        onnx = cls._load_onnx(settings, model_dir, manifest)
        baseline = cls._load_baseline(settings, model_dir, manifest)
        if onnx and baseline and onnx.backend and baseline.backend:
            version = f"ensemble({onnx.version}+{baseline.version})"
            log.info("loaded ensemble version=%s w_onnx=%.2f", version, settings.ensemble_onnx_weight)
            backend = EnsembleBackend(onnx.backend, baseline.backend, settings.ensemble_onnx_weight)
            return cls(backend, version, onnx.segment)
        if single := onnx or baseline:
            log.warning("model_backend=ensemble incomplete, fell back to %s", single.version)
            return single
        log.warning("no text model available")
        return cls(None, "none", False)

    @classmethod
    def _load_onnx(cls, settings: Settings, model_dir: Path, manifest: Manifest) -> "TextClassifier | None":
        picked = pick_onnx_file(model_dir, settings.onnx_precision)
        if not picked:
            return None
        onnx_file, precision = picked
        try:
            cfg_raw = _read_text(model_dir / "preprocess_config.json")
            cfg = json.loads(cfg_raw) if cfg_raw else {}
            check_manifest(manifest, "onnx")
            backend = OnnxBackend(model_dir, onnx_file, settings.max_seq_len)
        except Exception:
            log.exception("onnx_load_failed file=%s", onnx_file.name)
            return None
        version = version_label(str(manifest.get("model_version") or "onnx-unknown"), precision)
        log.info("loaded onnx model version=%s file=%s", version, onnx_file.name)
        return cls(backend, version, bool(cfg.get("segment")))

    @classmethod
    def _load_baseline(
        cls, settings: Settings, model_dir: Path, manifest: Manifest
    ) -> "TextClassifier | None":
        path = Path(settings.baseline_path)
        if not path.exists():
            return None
        try:
            check_manifest(manifest, "baseline")
            backend = BaselineBackend(path)
        except Exception:
            log.exception("baseline_load_failed")
            return None
        version = str(manifest.get("baseline_version") or "tfidf-baseline-v1")
        log.info("loaded baseline model version=%s", version)
        return cls(backend, version, False)

    def predict(self, text: str) -> TextResult:
        if not self.backend or not text.strip():
            return TextResult(0.0, "none", 0.0)
        return self.backend.predict(clean_text(text, segment=self.segment))
