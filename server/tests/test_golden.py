"""Golden test: chạy với MODEL THẬT trong server/models (bỏ qua nếu chưa có).
Dùng mỗi khi nhóm model giao phiên bản mới để phát hiện hồi quy."""
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.services.ocr import OcrEngine
from app.services.resources import Resources
from app.services.text_classifier import TextClassifier
from app.services.url_checker import UrlChecker

SERVER = Path(__file__).resolve().parents[1]
GOLDEN = SERVER / "tests" / "golden.jsonl"
CASES = [json.loads(line) for line in GOLDEN.read_text(encoding="utf-8").splitlines() if line.strip()]
MIN_ACCURACY = 0.9


@pytest.fixture(scope="module")
def real_client():
    models = SERVER / "models"
    settings = Settings(network_checks=False, ocr_enabled=False, client_api_keys="", hf_model_repo="",
                        hf_auto_update_minutes=0,
                        model_dir=str(models), baseline_path=str(models / "baseline.joblib"))
    classifier = TextClassifier.load(settings)
    if not classifier.ready:
        pytest.skip("Chưa có model trong server/models — bỏ qua golden test")
    from app import main

    res = Resources(settings=settings, classifier=classifier,
                    url_checker=UrlChecker(settings), ocr=OcrEngine(settings))
    original = main.Resources.load
    main.Resources.load = classmethod(lambda cls, s: res)
    with TestClient(main.app) as c:
        yield c
    main.Resources.load = original


def test_golden_accuracy(real_client):
    wrong = []
    for case in CASES:
        payload = {"text": case["text"], "links": case.get("links", [])}
        body = real_client.post("/v1/analyze", json=payload).json()
        if body["risk_level"] != case["expected"]:
            wrong.append(f"{case['expected']} → {body['risk_level']}: {case['text'][:60]}")
    accuracy = 1 - len(wrong) / len(CASES)
    assert accuracy >= MIN_ACCURACY, f"Độ chính xác {accuracy:.0%} < {MIN_ACCURACY:.0%}:\n" + "\n".join(wrong)
