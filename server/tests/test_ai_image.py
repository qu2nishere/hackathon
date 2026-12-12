"""CLIP AI-image detector (app/services/ai_image.py)."""

import json
import os
import sys
import time
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from app.config import Settings
from app.services.ai_image import AiImageDetector, clip_preprocess

TRAINING = Path(__file__).resolve().parents[2] / "training" / "scripts"


@pytest.mark.parametrize("size", [(300, 200), (200, 300), (224, 224), (1280, 719)])
def test_preprocess_matches_training(size):
    """The server must feed the ONNX model exactly what training fed it."""
    sys.path.insert(0, str(TRAINING))
    try:
        common = pytest.importorskip("ai_image_common")
    finally:
        sys.path.remove(str(TRAINING))
    rng = np.random.default_rng(0)
    img = Image.fromarray(rng.integers(0, 255, (size[1], size[0], 3), dtype=np.uint8))
    ours = clip_preprocess(img)
    assert ours.shape == (3, 224, 224) and ours.dtype == np.float32
    np.testing.assert_array_equal(ours, common.clip_preprocess(img))


def _write_model(folder: Path, bias: float) -> None:
    """Tiny ONNX with the real interface: pixel_values (B,3,224,224) -> p_ai (B,) = sigmoid(mean + bias)."""
    onnx = pytest.importorskip("onnx")
    from onnx import TensorProto, helper

    nodes = [
        helper.make_node("ReduceMean", ["pixel_values"], ["m"], axes=[1, 2, 3], keepdims=0),
        helper.make_node("Add", ["m", "b"], ["z"]),
        helper.make_node("Sigmoid", ["z"], ["p_ai"]),
    ]
    graph = helper.make_graph(
        nodes, "probe",
        [helper.make_tensor_value_info("pixel_values", TensorProto.FLOAT, ["B", 3, 224, 224])],
        [helper.make_tensor_value_info("p_ai", TensorProto.FLOAT, ["B"])],
        [helper.make_tensor("b", TensorProto.FLOAT, [], [bias])],
    )
    folder.mkdir(parents=True, exist_ok=True)
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 17)])
    model.ir_version = 8
    onnx.save(model, folder / "ai_image.onnx")
    (folder / "ai_image_meta.json").write_text(json.dumps({"backbone": "openai/clip-vit-base-patch16",
                                                           "threshold": 0.7}))


def test_detector_runs_the_onnx_model_and_follows_file_updates(tmp_path):
    _write_model(tmp_path / "ai_image", bias=5.0)  # p close to 1
    det = AiImageDetector(Settings(model_dir=str(tmp_path)))
    r = det.predict(Image.new("RGB", (400, 300), (128, 128, 128)))
    assert det.loaded and r.is_ai and r.probability > 0.99 and r.threshold == 0.7
    assert r.model_version == "clip-aigen-openai/clip-vit-base-patch16"

    time.sleep(0.01)
    _write_model(tmp_path / "ai_image", bias=-5.0)  # the auto-updater replaced the file
    path = tmp_path / "ai_image" / "ai_image.onnx"
    os.utime(path, (path.stat().st_atime, path.stat().st_mtime + 5))
    assert det.predict(Image.new("RGB", (400, 300))).is_ai is False


def test_training_layout_is_found_too(tmp_path):
    _write_model(tmp_path, bias=0.0)  # training/scripts writes server/models/ai_image.onnx
    assert AiImageDetector(Settings(model_dir=str(tmp_path))).predict(Image.new("RGB", (50, 50))) is not None


def test_missing_or_disabled_model_returns_none(tmp_path):
    assert AiImageDetector(Settings(model_dir=str(tmp_path))).predict(Image.new("RGB", (50, 50))) is None
    _write_model(tmp_path / "ai_image", bias=0.0)
    off = AiImageDetector(Settings(model_dir=str(tmp_path), ai_image_enabled=False))
    assert off.predict(Image.new("RGB", (50, 50))) is None


def test_broken_model_file_does_not_crash(tmp_path):
    (tmp_path / "ai_image").mkdir()
    (tmp_path / "ai_image" / "ai_image.onnx").write_bytes(b"not onnx")
    assert AiImageDetector(Settings(model_dir=str(tmp_path))).predict(Image.new("RGB", (50, 50))) is None
