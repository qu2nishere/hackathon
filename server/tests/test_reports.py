"""The three reports of /v1/analyze (document.md 7.1): text_report, image_reports, link_report."""

import base64
import io

import pytest
from PIL import Image

from app.schemas import AiImageResult
from app.services import pipeline


def analyze(client, **body) -> dict:
    r = client.post("/v1/analyze", json={"platform": "zalo", **body})
    assert r.status_code == 200, r.text
    return r.json()


def png(color=(200, 30, 30)) -> dict:
    buf = io.BytesIO()
    Image.new("RGB", (64, 64), color).save(buf, "PNG")
    return {"data": base64.b64encode(buf.getvalue()).decode(), "mime": "image/png"}


class FakeAi:
    """Stands in for AiImageDetector."""

    loaded, version = True, "clip-test"

    def __init__(self, p: float):
        self.p = p

    def predict(self, img):
        return AiImageResult(probability=self.p, is_ai=self.p >= 0.711, threshold=0.711,
                             model_version="clip-test")


@pytest.fixture
def resources(client):
    from app.main import app

    return app.state.resources


@pytest.fixture
def ocr_reads(resources, monkeypatch):
    """Set what OCR reads from every image."""
    box = {"text": ""}

    async def read(img):
        return box["text"]

    monkeypatch.setattr(resources.ocr, "read", read)
    monkeypatch.setattr(resources.ocr, "enabled", True)
    return box


# ---------- Report 1: text ----------

def test_text_report_shows_model_input_with_urltoken(client):
    body = analyze(client, text="Bạn trúng thưởng, nạp 30k phí ship rồi truy cập ngay vào: https://qua-tang-abc.top")
    t = body["text_report"]
    assert t["model_input"] == "Bạn trúng thưởng, nạp 30k phí ship rồi truy cập ngay vào: urltoken"
    assert t["model_used"] is True and t["skipped_reason"] is None
    assert t["scam_probability"] == pytest.approx(0.95) and t["risk_level"] == "dangerous"
    assert "TEXT_MODEL_SCAM" in {r["code"] for r in t["reasons"]}
    # link reasons belong to the link report, not to the text report
    assert not any(r["code"].startswith("URL_") for r in t["reasons"])


def test_text_report_says_why_the_model_did_not_run(client):
    only_link = analyze(client, text="https://tiemhoa-quan3.com")["text_report"]
    assert only_link["model_used"] is False and "chỉ có link" in only_link["skipped_reason"]


def test_fake_link_does_not_stop_the_text_model(client):
    body = analyze(client, text="Xác minh tài khoản tại https://vietc0mbank.com")
    t = body["text_report"]
    assert t["model_used"] is True and t["skipped_reason"] is None
    assert t["model_input"] == "Xác minh tài khoản tại urltoken"
    assert body["risk_level"] == "dangerous"


def test_rules_only_server_reports_missing_model(rules_only_client):
    t = analyze(rules_only_client, text="Gửi mã OTP cho mình nhé")["text_report"]
    assert t["model_used"] is False and "chưa có mô hình" in t["skipped_reason"]
    assert "RULE_OTP_REQUEST" in {r["code"] for r in t["reasons"]}


def test_no_text_no_text_report(client, ocr_reads):
    assert analyze(client, images=[png()])["text_report"] is None


# ---------- Report 2: images ----------

def test_image_report_has_ocr_text_model_and_ai_detector(client, resources, ocr_reads, monkeypatch):
    monkeypatch.setattr(resources, "ai_image", FakeAi(0.9))
    ocr_reads["text"] = "TUYỂN CTV làm tại nhà, nạp 500k nhận hoa hồng 30% tại tuyendung-ctv.top"
    body = analyze(client, text="Chị xem giúp em cái này", images=[png(), png((0, 0, 255))])
    assert len(body["image_reports"]) == 2
    img = body["image_reports"][0]
    assert img["index"] == 0 and img["ocr_text"] == ocr_reads["text"]
    assert img["model_input"].endswith("tại urltoken")
    assert img["text_scam_probability"] == pytest.approx(0.95)
    assert img["ai_generated"] == {"probability": 0.9, "is_ai": True, "threshold": 0.711,
                                   "model_version": "clip-test"}
    codes = {r["code"] for r in img["reasons"]}
    assert {"IMAGE_OCR_SCAM", "IMAGE_AI_GENERATED", "RULE_JOB_OFFER"} <= codes
    assert img["risk_level"] == "dangerous"
    assert "IMAGE_AI_GENERATED" in {r["code"] for r in body["reasons"]}  # also in the overall verdict
    assert body["ai_image_model_version"] == "clip-test"


def test_ai_image_alone_is_a_weak_signal(client, resources, ocr_reads, monkeypatch):
    monkeypatch.setattr(resources, "ai_image", FakeAi(0.95))
    body = analyze(client, images=[png()])
    img = body["image_reports"][0]
    assert img["ai_generated"]["is_ai"] and img["risk_level"] == "safe"
    assert body["risk_level"] == "safe"


def test_below_threshold_is_not_reported_as_ai(client, resources, ocr_reads, monkeypatch):
    monkeypatch.setattr(resources, "ai_image", FakeAi(0.3))
    img = analyze(client, images=[png()])["image_reports"][0]
    assert img["ai_generated"]["is_ai"] is False
    assert "IMAGE_AI_GENERATED" not in {r["code"] for r in img["reasons"]}


def test_image_report_says_why_text_was_not_read(client, resources, ocr_reads, monkeypatch):
    monkeypatch.setattr(resources.ocr, "enabled", False)
    img = analyze(client, images=[png()])["image_reports"][0]
    assert img["text_scam_probability"] is None and "OCR" in img["skipped_reason"]


def test_fake_link_in_message_still_analyzes_images(client, resources, ocr_reads, monkeypatch):
    monkeypatch.setattr(resources, "ai_image", FakeAi(0.8))
    ocr_reads["text"] = "Khuyến mãi lớn, nạp 200k nhận ngay 2 triệu"
    body = analyze(client, text="xem vietc0mbank.com", images=[png()])
    img = body["image_reports"][0]
    assert body["risk_level"] == "dangerous" and len(body["image_analysis"]) == 1
    assert img["skipped_reason"] is None and img["text_scam_probability"] == pytest.approx(0.95)
    assert img["ai_generated"]["is_ai"]


# ---------- Report 3: links ----------

def test_link_report_lists_message_and_image_links_with_their_source(client, ocr_reads, monkeypatch):
    ocr_reads["text"] = "Quét mã hoặc vào nhanqua-shopee.top để nhận quà"
    monkeypatch.setattr(pipeline, "decode_qr", lambda img: ["https://bit.ly/qua-tang"])
    body = analyze(client, text="Xem thêm https://quanan.com và https://quanan.com/menu", images=[png()])
    by_domain = {link["domain"]: link for link in body["link_report"]}
    assert by_domain["quanan.com"]["sources"] == [{"kind": "message", "image_index": None}]
    assert by_domain["nhanqua-shopee.top"]["sources"] == [{"kind": "image", "image_index": 0}]
    assert by_domain["bit.ly"]["sources"] == [{"kind": "image", "image_index": 0}]
    shopee = by_domain["nhanqua-shopee.top"]
    assert shopee["risk_level"] == "dangerous" and shopee["reasons"]
    assert body["image_reports"][0]["links"] == ["https://bit.ly/qua-tang", "https://nhanqua-shopee.top"]
    assert body["image_reports"][0]["risk_level"] == "dangerous"  # its own link is fake


def test_same_link_in_message_and_image_is_listed_once(client, ocr_reads):
    ocr_reads["text"] = "Đăng ký tại https://quanan.com ngay hôm nay"
    body = analyze(client, text="Quán mới https://quanan.com", images=[png()])
    links = [link for link in body["link_report"] if link["domain"] == "quanan.com"]
    assert len(links) == 1
    assert links[0]["sources"] == [{"kind": "message", "image_index": None},
                                   {"kind": "image", "image_index": 0}]


def test_safe_link_has_no_reasons(client):
    body = analyze(client, text="Xem tại https://vietcombank.com.vn")
    (link,) = body["link_report"]
    assert link["risk_level"] == "safe" and link["reasons"] == []


def test_health_reports_ai_image_detector(client):
    assert client.get("/health").json()["ai_image_loaded"] is False
