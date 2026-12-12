"""Link filter in front of the model: a clearly fake link is blocked, everything else reaches the model."""

import base64
import io

import pytest
from PIL import Image

from app.services import pipeline


def level(url_checker, url: str) -> str:
    return url_checker.scan([url])[0].risk_level


@pytest.mark.parametrize("url", [
    "https://lazada.saigoncenter.com",  # brand on somebody else's domain
    "https://momo-nhanqua.xyz",
    "https://vietc0mbank.com",
    "https://vietcombank.com.vn.abc.top",  # real address used as a subdomain
    "https://hanoi.gov.vn.abc.com",
    "https://xn--vietcombnk-6qi.com",  # vietcombаnk with a Cyrillic letter
    "https://faceb00k.com",
    "https://acb-xacminh.com",  # short brand + bait word
    "https://vietcombank.github.io",  # anyone can create a subdomain here
])
def test_fake_links_are_blocked(url_checker, url):
    assert level(url_checker, url) == "dangerous"


@pytest.mark.parametrize("url", [
    "https://vietcombank.com.vn/vi-VN", "https://portal.vietcombank.com.vn", "https://shopee.co.id/x",
    "https://hanoi.gov.vn", "https://cdn.discordapp.com/a.png", "https://t.me/abc", "https://google.com",
    "https://international-finance.com", "https://creditinfo.vn", "https://quanan.com",
    "http://192.168.1.1/login",
])
def test_normal_links_are_not_flagged(url_checker, url):
    assert level(url_checker, url) == "safe"


@pytest.mark.parametrize("url", ["https://airbnb.fr", "https://citibank.com.sg", "https://scb.vn-ipay.com"])
def test_brand_name_alone_is_left_to_the_model(url_checker, url):
    assert level(url_checker, url) == "suspicious"


def test_every_official_domain_passes(url_checker):
    domains = url_checker.domains.official | url_checker.domains.open_platforms
    assert len(domains) > 2000
    results = url_checker.scan([f"https://{d}" for d in domains])
    assert [r.domain for r in results if r.risk_level != "safe"] == []


def test_broken_url_does_not_crash(url_checker):
    assert url_checker.scan(["http://[::1"])[0].flags == ["INVALID_URL"]


@pytest.fixture
def model_calls(client, monkeypatch):
    """Texts given to the model."""
    from app.main import app

    classifier, calls = app.state.resources.classifier, []
    original = classifier.predict
    monkeypatch.setattr(classifier, "predict", lambda text: calls.append(text) or original(text))
    return calls


def analyze(client, **body) -> dict:
    r = client.post("/v1/analyze", json={"platform": "zalo", **body})
    assert r.status_code == 200, r.text
    return r.json()


def test_fake_link_skips_the_model(client, model_calls):
    body = analyze(client, text="Chiều nay đi ăn nhé, xem quán ở https://lazada.saigoncenter.com")
    assert body["risk_level"] == "dangerous" and body["risk_score"] >= 0.95
    assert body["text_analysis"] is None and model_calls == []
    assert "URL_TYPOSQUAT" in {r["code"] for r in body["reasons"]}


def test_fake_link_also_skips_ocr(client, model_calls, monkeypatch):
    async def fail(*args):
        raise AssertionError("image must not be analyzed")

    monkeypatch.setattr(pipeline, "_analyze_image", fail)
    buf = io.BytesIO()
    Image.new("RGB", (50, 50)).save(buf, "PNG")
    image = {"data": base64.b64encode(buf.getvalue()).decode(), "mime": "image/png"}
    body = analyze(client, text="xem vietc0mbank.com", images=[image])
    assert body["risk_level"] == "dangerous" and body["image_analysis"] == []


@pytest.mark.parametrize("text", [
    "Chiều nay đi ăn nhé",
    "Quán này ngon https://quanan.com",
    "Xem tại https://vietcombank.com.vn",
    "Đặt phòng ở https://airbnb.fr",
])
def test_everything_else_reaches_the_model(client, model_calls, text):
    body = analyze(client, text=text)
    assert len(model_calls) == 1 and body["text_analysis"] is not None
    assert body["risk_level"] == "safe"


def test_scam_text_with_a_real_link_is_still_caught(client, model_calls):
    body = analyze(client, text="Đọc mã OTP giúp mình, xem tại https://vietcombank.com.vn")
    assert len(model_calls) == 1 and body["risk_level"] == "dangerous"


def test_bank_name_with_its_own_link_is_not_impersonation(client):
    def codes(link: str) -> set[str]:
        return {r["code"] for r in analyze(client, text=f"Vietcombank: xem tại {link}")["reasons"]}

    assert "RULE_IMPERSONATION" not in codes("https://vietcombank.com.vn")
    assert "RULE_IMPERSONATION" in codes("https://quanan.com")


@pytest.mark.parametrize(("text", "expected"), [
    ("Xem lãi suất ở https://vietcombank.com.vn/lai-suat nhé", "Xem lãi suất ở  nhé"),
    ("Đọc ở bocongan.gov.vn.", "Đọc ở ."),
    ("Quán này https://quanan.com ngon", "Quán này https://quanan.com ngon"),  # unknown site
    ("Vào nhóm zalo.me/g/abc nhé", "Vào nhóm  nhé"),
    ("Quán này https://www.foody.vn/abc ngon", "Quán này  ngon"),  # popular site
    ("Quán ở https://maps.app.goo.gl/abc nha", "Quán ở  nha"),
    ("Xem https://bit.ly/abc nha", "Xem https://bit.ly/abc nha"),  # hidden target
    ("Xem https://abc.weebly.com nha", "Xem https://abc.weebly.com nha"),  # free hosting
    ("Xem https://abc.vercel.app nha", "Xem https://abc.vercel.app nha"),
    ("Xem https://sites.google.com/view/abc nha", "Xem https://sites.google.com/view/abc nha"),
    ("Tải https://drive.google.com/a.apk nha", "Tải https://drive.google.com/a.apk nha"),
    ("Gửi mail cho a@vietcombank.com.vn", "Gửi mail cho a@vietcombank.com.vn"),
])
def test_only_well_known_links_are_cut_before_the_model(client, model_calls, text, expected):
    analyze(client, text=text)
    assert model_calls == [expected]


def test_login_bait_needs_an_unknown_link(client):
    text = "Bình chọn giúp bé nhà mình, đăng nhập facebook là được {}"

    def codes(link: str) -> set[str]:
        return {r["code"] for r in analyze(client, text=text.format(link))["reasons"]}

    assert analyze(client, text=text.format("https://abc.weebly.com"))["risk_level"] != "safe"
    assert "RULE_LOGIN_BAIT" in codes("https://abc.weebly.com")
    assert "RULE_LOGIN_BAIT" not in codes("https://www.facebook.com/abc")


@pytest.mark.parametrize("link", ["https://vietcombank.com.vn", "https://tiemhoa-quan3.com"])
def test_message_with_only_a_link_skips_the_model(client, model_calls, link):
    body = analyze(client, text=link)
    assert model_calls == [] and body["risk_level"] == "safe" and body["text_analysis"] is None


def test_fake_link_inside_an_image_skips_the_model(client, model_calls, monkeypatch):
    from app.main import app

    async def read(img):
        return "Vietcombank thong bao truy cap https://vietcombank-xacminh.top"

    monkeypatch.setattr(app.state.resources.ocr, "read", read)
    buf = io.BytesIO()
    Image.new("RGB", (50, 50)).save(buf, "PNG")
    image = {"data": base64.b64encode(buf.getvalue()).decode(), "mime": "image/png"}
    body = analyze(client, images=[image])
    assert model_calls == [] and body["risk_level"] == "dangerous"
