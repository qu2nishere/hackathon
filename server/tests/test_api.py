def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200 and r.json()["model_loaded"] is True


def test_empty_input(client):
    r = client.post("/v1/analyze", json={"platform": "zalo", "text": "  "})
    assert r.status_code == 400 and r.json()["error"]["code"] == "EMPTY_INPUT"


def test_scam_message(client):
    r = client.post("/v1/analyze", json={
        "platform": "discord",
        "text": "Tuyển CTV làm nhiệm vụ, nạp 200k nhận hoa hồng 30%",
        "links": ["http://shopee-quatang.xyz"],
    })
    body = r.json()
    assert r.status_code == 200
    assert body["risk_level"] == "dangerous"
    assert {x["code"] for x in body["reasons"]} & {"URL_BLACKLISTED", "TEXT_MODEL_SCAM"}


def test_validation_error_hides_input(client):
    r = client.post("/v1/analyze", json={"text": "x" * 6000})
    assert r.status_code == 422 and "xxxx" not in r.text


def test_text_only_url_without_client_filter(rules_only_client):
    body = rules_only_client.post("/v1/analyze", json={
        "platform": "instagram", "text": "shopee-quatang[.]xyz", "links": [],
        "client": {"version": "0.1.0"},
    }).json()
    assert body["risk_level"] == "dangerous"
    assert body["url_analysis"][0]["domain"] == "shopee-quatang.xyz"


def test_telegram_is_no_longer_a_platform(client):
    """Telegram was replaced by Instagram (document.md 7.1, v2.4)."""
    r = client.post("/v1/analyze", json={"platform": "telegram", "text": "xin chào"})
    assert r.status_code == 422
    assert client.post("/v1/analyze", json={"platform": "instagram", "text": "xin chào"}).status_code == 200
