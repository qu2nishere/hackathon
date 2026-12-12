from app.schemas import UrlAnalysis
from app.services.fusion import fuse, score_image_section, score_text_section
from app.services.rules import RuleHit
from app.services.text_classifier import TextResult


def test_confident_text_alone_is_dangerous():
    assert fuse(TextResult(0.95, "other_scam", 0.0), [], [], []).risk_level == "dangerous"


def test_normal_text_is_safe():
    r = fuse(TextResult(0.05, "none", 0.9), [], [], [])
    assert r.risk_level == "safe" and r.category == "none"


def test_blacklist_overrides():
    u = UrlAnalysis(url="x", final_url="x", domain="evil.top", risk_level="dangerous",
                    risk_score=1.0, flags=["BLACKLISTED"])
    assert fuse(None, [], [u], []).risk_score >= 0.95


def test_category_from_rules():
    hit = RuleHit("RULE_JOB_OFFER", "…", 0.25, "fake_job")
    assert fuse(TextResult(0.9, "other_scam", 0.0), [], [], [hit]).category == "fake_job"


def test_rules_only_mode_raises_rule_weight():
    hit = RuleHit("RULE_OTP_REQUEST", "…", 0.35, "phishing_account")
    assert fuse(None, [], [], [hit]).risk_level == "safe"                      # có model: luật chỉ là phụ
    assert fuse(None, [], [], [hit], rules_only=True).risk_level == "suspicious"


def test_rules_only_never_dangerous_from_rules_alone():
    hits = [RuleHit("RULE_OTP_REQUEST", "…", 0.35), RuleHit("RULE_FEE_REQUEST", "…", 0.25),
            RuleHit("RULE_URGENCY", "…", 0.1)]
    assert fuse(None, [], [], hits, rules_only=True).risk_level == "suspicious"


def test_asking_for_otp_is_dangerous_with_model_only():
    hits = [RuleHit("RULE_OTP_REQUEST", "…", 0.35, "phishing_account", decisive=True)]
    low = TextResult(0.3, "none", 0.0)
    assert fuse(low, [], [], hits).risk_level == "dangerous"
    assert score_text_section(0.3, hits).risk_level == "dangerous"
    assert score_image_section(0.3, hits).risk_level == "dangerous"
    assert fuse(None, [], [], hits, rules_only=True).risk_level == "suspicious"
