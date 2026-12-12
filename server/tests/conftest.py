import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.services.ocr import OcrEngine
from app.services.resources import Resources
from app.services.text_classifier import TextClassifier, TextResult
from app.services.url_checker import UrlChecker


class FakeBackend:
    """Giả lập model: có 'otp' hoặc 'nạp' thì coi là lừa đảo."""

    def predict(self, cleaned: str) -> TextResult:
        scam = 0.95 if ("otp" in cleaned or "nạp" in cleaned) else 0.05
        return TextResult(scam, "other_scam" if scam >= 0.5 else "none", 0.0)


@pytest.fixture
def settings() -> Settings:
    return Settings(network_checks=False, ocr_enabled=False, client_api_keys="", gsb_api_key="",
                    hf_auto_update_minutes=0)


@pytest.fixture
def url_checker(settings) -> UrlChecker:
    return UrlChecker(settings)


def _client(monkeypatch, settings, classifier: TextClassifier):
    from app import main

    fake = Resources(settings=settings, classifier=classifier,
                     url_checker=UrlChecker(settings), ocr=OcrEngine(settings))
    monkeypatch.setattr(main.Resources, "load", classmethod(lambda cls, s: fake))
    return TestClient(main.app)


@pytest.fixture
def client(monkeypatch, settings):
    with _client(monkeypatch, settings, TextClassifier(FakeBackend(), "fake-v0", False)) as c:
        yield c


@pytest.fixture
def rules_only_client(monkeypatch, settings):
    """Server chưa có model văn bản (tình trạng trước khi nhóm model giao file)."""
    with _client(monkeypatch, settings, TextClassifier(None, "none", False)) as c:
        yield c
