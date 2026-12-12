from app.schemas import UrlAnalysis
from app.services.fusion import fuse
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
