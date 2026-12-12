"""Link filter: every link is cut out of the text (`urltoken`) and checked in the link report; the wording
always reaches the model. A clearly fake link makes the overall verdict dangerous."""

import base64
import io

import pytest
from PIL import Image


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


def test_fake_link_is_cut_out_and_the_model_still_reads_the_text(client, model_calls):
    """The link goes to the link report, the wording (with `urltoken`) still goes to the model."""
    body = analyze(client, text="Chiều nay đi ăn nhé, xem quán ở https://lazada.saigoncenter.com")
    assert model_calls == ["Chiều nay đi ăn nhé, xem quán ở urltoken"]
    assert body["risk_level"] == "dangerous" and body["risk_score"] >= 0.95  # the fake link sets the verdict
    assert body["text_analysis"] is not None and body["text_report"]["model_used"] is True
    assert "URL_TYPOSQUAT" in {r["code"] for r in body["reasons"]}
    (link,) = body["link_report"]
    assert link["domain"] == "saigoncenter.com" and link["risk_level"] == "dangerous"


def test_fake_link_in_the_message_does_not_stop_ocr(client, model_calls, monkeypatch):
    from app.main import app

    async def read(img):
        return "Nạp 500k để nhận quà tri ân khách hàng"

    monkeypatch.setattr(app.state.resources.ocr, "read", read)
    buf = io.BytesIO()
    Image.new("RGB", (50, 50)).save(buf, "PNG")
    image = {"data": base64.b64encode(buf.getvalue()).decode(), "mime": "image/png"}
    body = analyze(client, text="xem vietc0mbank.com", images=[image])
    assert body["risk_level"] == "dangerous" and len(body["image_analysis"]) == 1
    assert "Nạp 500k để nhận quà tri ân khách hàng" in model_calls
    assert body["image_reports"][0]["text_scam_probability"] is not None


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
    ("Quán này https://quanan.com ngon", "Quán này urltoken ngon"),  # unknown site -> urltoken
    ("Vào nhóm zalo.me/g/abc nhé", "Vào nhóm  nhé"),
    ("Quán này https://www.foody.vn/abc ngon", "Quán này  ngon"),  # popular site
    ("Quán ở https://maps.app.goo.gl/abc nha", "Quán ở  nha"),
    ("Xem https://bit.ly/abc nha", "Xem urltoken nha"),  # hidden target
    ("Xem https://abc.weebly.com nha", "Xem urltoken nha"),  # free hosting
    ("Xem https://abc.vercel.app nha", "Xem urltoken nha"),
    ("Xem https://sites.google.com/view/abc nha", "Xem urltoken nha"),
    ("Tải https://drive.google.com/a.apk nha", "Tải urltoken nha"),
    ("truy cập ngay vào: https://qua-tang-abc.xyz", "truy cập ngay vào: urltoken"),
    ("truy cập ngay vào: qua-tang[.]xyz nhé", "truy cập ngay vào: urltoken nhé"),  # evasive spellings
    ("vào abc dot store để nhận", "vào urltoken để nhận"),
    ("vào hxxps://abc.top/qua nhé", "vào urltoken nhé"),
    ("Chiều nay điểm chấm thi có rồi . Mai báo nhé", "Chiều nay điểm chấm thi có rồi . Mai báo nhé"),
    ("Gửi mail cho a@vietcombank.com.vn", "Gửi mail cho a@vietcombank.com.vn"),
])
def test_links_become_urltoken_and_well_known_links_are_cut(client, model_calls, text, expected):
    """Model input: unknown links -> `urltoken` (as in training), well-known safe links cut out."""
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


def test_fake_link_inside_an_image_is_cut_out_of_the_ocr_text(client, model_calls, monkeypatch):
    from app.main import app

    async def read(img):
        return "Vietcombank thong bao truy cap https://vietcombank-xacminh.top"

    monkeypatch.setattr(app.state.resources.ocr, "read", read)
    buf = io.BytesIO()
    Image.new("RGB", (50, 50)).save(buf, "PNG")
    image = {"data": base64.b64encode(buf.getvalue()).decode(), "mime": "image/png"}
    body = analyze(client, images=[image])
    assert model_calls == ["Vietcombank thong bao truy cap urltoken"] and body["risk_level"] == "dangerous"
    (link,) = body["link_report"]
    assert link["risk_level"] == "dangerous" and link["sources"] == [{"kind": "image", "image_index": 0}]
