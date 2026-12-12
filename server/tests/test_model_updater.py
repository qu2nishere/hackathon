"""Auto-update of the text model while the server runs (app/services/model_updater.py). No network."""

from types import SimpleNamespace

import pytest

from app import main
from app.config import Settings
from app.services import model_updater as mu
from app.services.text_classifier import TextClassifier, TextResult


class Backend:
    def predict(self, cleaned: str) -> TextResult:
        return TextResult(0.5, "none", 0.0)


def _res(tmp_path, classifier: TextClassifier, **kw):
    s = Settings(model_dir=str(tmp_path), baseline_path=str(tmp_path / "baseline.joblib"),
                 hf_model_repo="org/repo", hf_auto_update_minutes=5, **kw)
    return SimpleNamespace(settings=s, classifier=classifier)


@pytest.fixture
def hub(monkeypatch):
    """Fake Hub: remote commit, local commit, downloads and what TextClassifier.load returns."""
    state = SimpleNamespace(remote="bbbbbbb1", local="aaaaaaa1", downloads=[],
                            loaded=TextClassifier(Backend(), "v-new", False))

    def fake_download(repo, model_dir, revision, token, include_fp32):
        state.downloads.append(revision)
        state.local = revision

    monkeypatch.setattr(mu, "remote_commit", lambda *a: state.remote)
    monkeypatch.setattr(mu, "local_commit", lambda d: state.local)
    monkeypatch.setattr(mu, "download_model", fake_download)
    monkeypatch.setattr(mu.TextClassifier, "load", classmethod(lambda cls, s: state.loaded))
    return state


async def test_new_commit_is_downloaded_pinned_and_swapped_in(tmp_path, hub):
    res = _res(tmp_path, TextClassifier(Backend(), "v-old", False))
    assert await mu.ModelUpdater(res).check_once() is True
    assert hub.downloads == ["bbbbbbb1"]  # the exact commit, not "main"
    assert res.classifier.version == "v-new"


async def test_same_commit_does_nothing(tmp_path, hub):
    hub.remote = hub.local
    res = _res(tmp_path, TextClassifier(Backend(), "v-old", False))
    assert await mu.ModelUpdater(res).check_once() is False
    assert hub.downloads == [] and res.classifier.version == "v-old"


async def test_empty_model_dir_gets_the_model(tmp_path, hub):
    hub.local = None
    res = _res(tmp_path, TextClassifier(None, "none", False))
    assert await mu.ModelUpdater(res).check_once() is True
    assert res.classifier.ready


async def test_broken_new_model_keeps_the_old_one(tmp_path, hub):
    hub.loaded = TextClassifier(None, "none", False)
    res = _res(tmp_path, TextClassifier(Backend(), "v-old", False))
    assert await mu.ModelUpdater(res).check_once() is False
    assert res.classifier.version == "v-old"


async def test_hub_unreachable_is_not_fatal(tmp_path, hub, monkeypatch):
    def offline(*a):
        raise OSError("429")

    monkeypatch.setattr(mu, "remote_commit", offline)
    res = _res(tmp_path, TextClassifier(Backend(), "v-old", False))
    assert await mu.ModelUpdater(res).check_once() is False
    assert hub.downloads == []


async def test_download_failure_keeps_the_old_model(tmp_path, hub, monkeypatch):
    def fail(*a, **kw):
        raise OSError("disk full")

    monkeypatch.setattr(mu, "download_model", fail)
    res = _res(tmp_path, TextClassifier(Backend(), "v-old", False))
    assert await mu.ModelUpdater(res).check_once() is False
    assert res.classifier.version == "v-old"


@pytest.mark.parametrize(("minutes", "repo", "started"), [(5, "org/repo", True), (0, "org/repo", False),
                                                          (5, "", False)])
def test_server_starts_updater_only_when_configured(monkeypatch, settings, minutes, repo, started):
    from fastapi.testclient import TestClient

    from app.services.ocr import OcrEngine
    from app.services.resources import Resources
    from app.services.url_checker import UrlChecker

    s = settings.model_copy(update={"hf_auto_update_minutes": minutes, "hf_model_repo": repo})
    fake = Resources(settings=s, classifier=TextClassifier(None, "none", False),
                     url_checker=UrlChecker(s), ocr=OcrEngine(s))
    monkeypatch.setattr(main.Resources, "load", classmethod(lambda cls, _: fake))
    runs = []

    async def fake_run(self):
        runs.append(self.repo)

    monkeypatch.setattr(main.ModelUpdater, "run", fake_run)
    with TestClient(main.app) as c:
        assert c.get("/health").status_code == 200
    assert bool(runs) is started
