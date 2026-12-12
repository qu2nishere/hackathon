"""Server chưa có model: vẫn phải trả kết quả có ích, không trả 503."""
import json
from pathlib import Path

import pytest

DEMO_FILE = Path(__file__).resolve().parents[2] / "demo" / "sample_messages.json"
DEMO = json.loads(DEMO_FILE.read_text(encoding="utf-8"))


def analyze(client, text: str, links: list[str] | None = None) -> dict:
    r = client.post("/v1/analyze", json={"platform": "zalo", "text": text, "links": links or []})
    assert r.status_code == 200, r.text
    return r.json()


def test_health_reports_no_model(rules_only_client):
    assert rules_only_client.get("/health").json()["model_loaded"] is False


def test_text_without_model_is_not_503(rules_only_client):
    body = analyze(rules_only_client, "Bạn đọc giúp mình mã OTP vừa gửi về máy với")
    assert body["model_version"] == "rules-only"
    assert body["text_analysis"] is None
    assert body["risk_level"] == "suspicious"
    assert "RULE_OTP_REQUEST" in {r["code"] for r in body["reasons"]}


def test_blacklisted_link_is_dangerous_without_model(rules_only_client):
    body = analyze(rules_only_client, "Xác minh tài khoản tại link", ["http://vietcornbank-xacminh.top"])
    assert body["risk_level"] == "dangerous"


@pytest.mark.parametrize("m", DEMO, ids=lambda m: f"demo{m['id']}")
def test_demo_messages_rules_only(rules_only_client, m):
    """Không có model: tin lừa đảo ít nhất phải 'đáng ngờ', tin bình thường phải 'an toàn'."""
    level = analyze(rules_only_client, m["text"], m["links"])["risk_level"]
    if m["expected"] == "safe":
        assert level == "safe"
    else:
        assert level in ("suspicious", "dangerous")
