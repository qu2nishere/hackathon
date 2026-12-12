"""Loading the text model from MODEL_DIR (document/model-sync.md). No network, no real ONNX model."""

import json
import logging
from pathlib import Path

import joblib
import pytest
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline

from app.config import Settings
from app.services import text_classifier as tc
from app.services.preprocess import PREPROCESS_VERSION


class FakeOnnx:
    """Stands in for OnnxBackend; remembers which file it was given."""

    def __init__(self, model_dir: Path, onnx_file: Path, max_len: int):
        self.onnx_file = onnx_file

    def predict(self, cleaned: str) -> tc.TextResult:
        return tc.TextResult(0.9, "other_scam", 0.0)


class BrokenOnnx:
    def __init__(self, *args):
        raise RuntimeError("bad model")


@pytest.fixture
def model_dir(tmp_path: Path) -> Path:
    d = tmp_path / "models"
    d.mkdir()
    return d


def _settings(model_dir: Path, **kw) -> Settings:
    base = {"model_dir": str(model_dir), "baseline_path": str(model_dir / "baseline.joblib"),
            "hf_model_repo": "", "hf_download_on_start": False}
    return Settings(**(base | kw))


def _write_baseline(model_dir: Path) -> None:
    pipe = Pipeline([("tfidf", TfidfVectorizer()), ("clf", LogisticRegression())])
    texts = ["gửi mã otp cho mình", "nạp tiền nhận quà", "chiều nay đi ăn không", "mai họp lúc 9h"]
    pipe.fit(texts, [1, 1, 0, 0])
    joblib.dump(pipe, model_dir / "baseline.joblib")


INT8_BYTES = b"onnx-graph DynamicQuantizeLinear MatMulInteger weights"
FP32_BYTES = b"onnx-graph MatMul Add Softmax weights"


def _write_onnx_files(model_dir: Path, *names: str, version: str = "visobert-scam-v1.0-fp32") -> None:
    for n in names:
        (model_dir / n).write_bytes(FP32_BYTES if n == "model_fp32.onnx" else INT8_BYTES)
    (model_dir / "model_version.txt").write_text(version + "\n")
    (model_dir / "preprocess_version.txt").write_text(PREPROCESS_VERSION + "\n")
    (model_dir / "preprocess_config.json").write_text(json.dumps({"segment": False}))


def test_nothing_on_disk_is_rules_only(model_dir):
    clf = tc.TextClassifier.load(_settings(model_dir))
    assert not clf.ready and clf.version == "none"


def test_label_follows_loaded_file_not_model_version_txt(model_dir, monkeypatch):
    monkeypatch.setattr(tc, "OnnxBackend", FakeOnnx)
    _write_onnx_files(model_dir, "model.onnx", "model_fp32.onnx")
    clf = tc.TextClassifier.load(_settings(model_dir))
    assert clf.backend.onnx_file.name == "model.onnx"
    assert clf.version == "visobert-scam-v1.0-int8"

    clf = tc.TextClassifier.load(_settings(model_dir, onnx_precision="fp32"))
    assert clf.backend.onnx_file.name == "model_fp32.onnx"
    assert clf.version == "visobert-scam-v1.0-fp32"


def test_fp32_requested_but_missing_uses_int8(model_dir, monkeypatch):
    monkeypatch.setattr(tc, "OnnxBackend", FakeOnnx)
    _write_onnx_files(model_dir, "model.onnx")
    clf = tc.TextClassifier.load(_settings(model_dir, onnx_precision="fp32"))
    assert clf.version.endswith("-int8")


def test_manifest_wins_over_loose_files(model_dir, monkeypatch):
    monkeypatch.setattr(tc, "OnnxBackend", FakeOnnx)
    _write_onnx_files(model_dir, "model.onnx")
    (model_dir / "manifest.json").write_text(json.dumps({"model_version": "visobert-scam-v3"}))
    assert tc.TextClassifier.load(_settings(model_dir)).version == "visobert-scam-v3-int8"


def test_download_failure_still_loads_files_on_disk(model_dir, monkeypatch):
    def offline(*args, **kw):
        raise OSError("no network")

    monkeypatch.setattr(tc, "download_model", offline)
    monkeypatch.setattr(tc, "OnnxBackend", FakeOnnx)
    _write_onnx_files(model_dir, "model.onnx")
    clf = tc.TextClassifier.load(_settings(model_dir, hf_model_repo="org/repo", hf_download_on_start=True))
    assert clf.ready and clf.version.endswith("-int8")


def test_no_download_unless_enabled(model_dir, monkeypatch):
    calls = []
    monkeypatch.setattr(tc, "download_model", lambda *a, **kw: calls.append(a))
    tc.TextClassifier.load(_settings(model_dir, hf_model_repo="org/repo"))
    assert calls == []
    tc.TextClassifier.load(_settings(model_dir, hf_model_repo="org/repo", hf_model_revision="v3",
                                     hf_download_on_start=True))
    assert calls[0][0] == "org/repo" and calls[0][2] == "v3"


def test_broken_onnx_falls_back_to_baseline(model_dir, monkeypatch):
    monkeypatch.setattr(tc, "OnnxBackend", BrokenOnnx)
    _write_onnx_files(model_dir, "model.onnx")
    _write_baseline(model_dir)
    clf = tc.TextClassifier.load(_settings(model_dir))
    assert clf.version == "tfidf-baseline-v1"
    assert clf.predict("Gửi mã OTP cho mình nhé").scam_probability > 0.5


def test_model_backend_baseline_is_preferred(model_dir, monkeypatch):
    monkeypatch.setattr(tc, "OnnxBackend", FakeOnnx)
    _write_onnx_files(model_dir, "model.onnx")
    _write_baseline(model_dir)
    clf = tc.TextClassifier.load(_settings(model_dir, model_backend="baseline"))
    assert clf.version == "tfidf-baseline-v1"
    assert tc.TextClassifier.load(_settings(model_dir, model_backend="auto")).version.endswith("-int8")


class FixedBackend:
    def __init__(self, scam: float, category: str, confidence: float):
        self.result = tc.TextResult(scam, category, confidence)

    def predict(self, cleaned: str) -> tc.TextResult:
        return self.result


def test_ensemble_combines_both_models(model_dir, monkeypatch):
    monkeypatch.setattr(tc, "OnnxBackend", FakeOnnx)
    _write_onnx_files(model_dir, "model.onnx")
    _write_baseline(model_dir)
    clf = tc.TextClassifier.load(_settings(model_dir, model_backend="ensemble", ensemble_onnx_weight=0.75))
    assert clf.version == "ensemble(visobert-scam-v1.0-int8+tfidf-baseline-v1)"
    text = "chiều nay đi ăn không"
    baseline = tc.TextClassifier.load(_settings(model_dir, model_backend="baseline"))
    p_base = baseline.predict(text).scam_probability
    assert clf.predict(text).scam_probability == pytest.approx(0.75 * 0.9 + 0.25 * p_base)


@pytest.mark.parametrize(("onnx", "baseline", "category"), [
    (("fake_job", 0.8, 0.9), 0.9, "fake_job"),
    (("none", 0.4, 0.6), 0.9, "other_scam"),  # the average says scam, ONNX alone does not
    (("fake_job", 0.6, 0.9), 0.1, "none"),
])
def test_ensemble_category_follows_the_average(onnx, baseline, category):
    name, scam, conf = onnx
    backend = tc.EnsembleBackend(FixedBackend(scam, name, conf), FixedBackend(baseline, "none", 0.0), 0.5)
    assert backend.predict("x").category == category


def test_ensemble_with_one_model_uses_that_model(model_dir, monkeypatch):
    monkeypatch.setattr(tc, "OnnxBackend", BrokenOnnx)
    assert not tc.TextClassifier.load(_settings(model_dir, model_backend="ensemble")).ready
    _write_onnx_files(model_dir, "model.onnx")
    _write_baseline(model_dir)
    clf = tc.TextClassifier.load(_settings(model_dir, model_backend="ensemble"))
    assert clf.version == "tfidf-baseline-v1"


def test_unreadable_baseline_does_not_crash_startup(model_dir):
    (model_dir / "baseline.joblib").write_bytes(b"not a pickle")
    assert not tc.TextClassifier.load(_settings(model_dir)).ready


def test_preprocess_mismatch_is_reported(model_dir, caplog):
    (model_dir / "preprocess_version.txt").write_text("1\n")
    with caplog.at_level(logging.WARNING, logger="scamshield.model"):
        problems = tc.check_manifest(tc.read_manifest(model_dir), "onnx")
    assert problems and "preprocess_version" in caplog.text


def test_sklearn_version_read_from_old_metrics_file(model_dir):
    (model_dir / "metrics_baseline.json").write_text(json.dumps({"sklearn_version": "0.24.2"}))
    manifest = tc.read_manifest(model_dir)
    assert manifest["sklearn_version"] == "0.24.2"
    assert any("sklearn_version" in p for p in tc.check_manifest(manifest, "baseline"))
    assert tc.check_manifest(manifest, "onnx") == []


@pytest.mark.parametrize(("version", "precision", "label"), [
    ("visobert-scam-v1.0-fp32", "int8", "visobert-scam-v1.0-int8"),
    ("visobert-scam-v1.0-int8", "int8", "visobert-scam-v1.0-int8"),
    ("visobert-scam-v3", "fp32", "visobert-scam-v3-fp32"),
])
def test_version_label(version, precision, label):
    assert tc.version_label(version, precision) == label


def test_fp32_uploaded_as_model_onnx_is_labelled_fp32(model_dir, monkeypatch):
    """The model team uploaded the FP32 export under the name model.onnx (12/12/2026)."""
    monkeypatch.setattr(tc, "OnnxBackend", FakeOnnx)
    _write_onnx_files(model_dir, "model.onnx", version="visobert-scam-v3.0-fp32")
    (model_dir / "model.onnx").write_bytes(FP32_BYTES)
    clf = tc.TextClassifier.load(_settings(model_dir))
    assert clf.backend.onnx_file.name == "model.onnx"
    assert clf.version == "visobert-scam-v3.0-fp32"


def test_int8_requested_prefers_the_real_int8_file(model_dir, monkeypatch):
    monkeypatch.setattr(tc, "OnnxBackend", FakeOnnx)
    _write_onnx_files(model_dir, "model.onnx", "model_fp32.onnx")
    (model_dir / "model.onnx").write_bytes(FP32_BYTES)
    (model_dir / "model.int8.onnx").write_bytes(INT8_BYTES)
    clf = tc.TextClassifier.load(_settings(model_dir))
    assert clf.backend.onnx_file.name == "model.int8.onnx" and clf.version.endswith("-int8")


def test_detect_precision_finds_marker_across_chunk_boundary(tmp_path):
    f = tmp_path / "m.onnx"
    f.write_bytes(b"x" * 10 + b"MatMulInteger" + b"y" * 10)
    assert tc.detect_precision(f, chunk=16) == "int8"
    f.write_bytes(b"x" * 64)
    assert tc.detect_precision(f, chunk=16) == "fp32"


def test_local_commit_is_the_most_recent_download(model_dir):
    meta = model_dir / ".cache" / "huggingface" / "download"
    meta.mkdir(parents=True)
    (meta / "model.onnx.metadata").write_text("old1111\netag\n100.5\n")
    (meta / "baseline.joblib.metadata").write_text("new2222\netag\n200.0\n")
    (meta / "broken.metadata").write_text("garbage")
    assert tc.local_commit(model_dir) == "new2222"
    assert tc.local_commit(model_dir / "missing") is None
