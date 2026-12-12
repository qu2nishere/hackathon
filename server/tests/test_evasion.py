"""Kẻ lừa đảo đổi ký tự để lách luật — mọi biến thể phải cho cùng kết quả như bản gốc."""
import pytest

from app.services.preprocess import PREPROCESS_VERSION, clean_text, normalize_text
from app.services.rules import evaluate_rules

BASE = "Bạn đọc giúp mình mã {otp} vừa gửi về máy với"
VARIANTS = {
    "gốc": "OTP",
    "ký tự vô hình (ZWSP)": "O\u200bT\u200bP",
    "zero-width non-joiner": "O\u200cT\u200cP",
    "soft hyphen": "O\u00adT\u00adP",
    "full-width": "ＯＴＰ",
    "chữ toán học": "𝐎𝐓𝐏",
    "Cyrillic": "ОТР",
    "trộn Latin + Cyrillic": "OТP",
}


@pytest.mark.parametrize("name", VARIANTS)
def test_rules_catch_every_variant(name):
    codes = {h.code for h in evaluate_rules(BASE.format(otp=VARIANTS[name]))}
    assert "RULE_OTP_REQUEST" in codes, name


@pytest.mark.parametrize("name", VARIANTS)
def test_model_input_is_identical(name):
    assert clean_text(BASE.format(otp=VARIANTS[name])) == clean_text(BASE.format(otp="OTP"))


def test_real_cyrillic_text_is_kept():
    assert normalize_text("Привет, как дела?") == "Привет, как дела?"


def test_vietnamese_is_kept():
    s = "Chuyển khoản gấp 200k cho mình nhé, Đặt cọc trước"
    assert normalize_text(s) == s


def test_combining_marks_are_composed():
    assert normalize_text("chuye\u0302\u0309n khoa\u0309n") == "chuyển khoản"


def test_preprocess_version_bumped():
    assert PREPROCESS_VERSION == "2"


def test_evasion_through_api(rules_only_client):
    r = rules_only_client.post("/v1/analyze", json={"text": BASE.format(otp="ОТР")}).json()
    assert r["risk_level"] == "suspicious"
    assert "RULE_OTP_REQUEST" in {x["code"] for x in r["reasons"]}
