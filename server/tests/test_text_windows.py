"""Long chats are scored a few messages at a time, so small talk does not hide a scam (text_windows.py)."""

from app.services.text_classifier import TextResult
from app.services.text_windows import MAX_SINGLE_LINES, MAX_WINDOWS, pieces_of, predict_windows, split_windows

SCAM = "Chúc mừng bạn trúng thưởng, nạp 50k phí nhận quà tại urltoken"
CHAT = [f"Hôm qua đi đâu thế {i}" for i in range(36)]


def diluting(text: str) -> TextResult:
    """Like the real model on a long input: the score falls with the share of small talk."""
    lines = [ln for ln in text.splitlines() if ln.strip()]
    p = sum("nạp" in ln for ln in lines) / max(1, len(lines))
    return TextResult(p, "other_scam" if p >= 0.5 else "none", p)


def test_short_text_is_one_piece():
    assert split_windows("a\n\nb\n c ") == ["a\nb\nc"]
    assert split_windows("   \n") == []


def test_windows_cover_every_line_and_end_on_the_newest():
    lines = [f"m{i}" for i in range(10)]
    pieces = split_windows("\n".join(lines))
    assert pieces[-1] == "m7\nm8\nm9"
    assert pieces[0].startswith("m0")
    assert {ln for p in pieces for ln in p.splitlines()} == set(lines)


def test_window_count_is_capped_keeping_the_newest():
    lines = [f"m{i}" for i in range(500)]
    pieces = split_windows("\n".join(lines))
    assert len(pieces) == MAX_WINDOWS
    assert pieces[-1].endswith("m499")


def test_scam_at_the_end_of_a_long_chat_is_found():
    text = "\n".join([*CHAT, SCAM])
    assert diluting(text).scam_probability < 0.1  # the problem: one pass over everything
    w = predict_windows(diluting, text)
    assert w.result.scam_probability == 1.0 and w.excerpt == SCAM and w.windows > 1


def test_lines_are_also_read_one_by_one_within_budget():
    pieces = pieces_of("\n".join([*CHAT, SCAM]))
    assert SCAM in pieces and CHAT[-1] in pieces
    long = pieces_of("\n".join(f"m{i}" for i in range(500)))
    assert len(long) == MAX_WINDOWS + MAX_SINGLE_LINES and "m499" in long and "m0" not in long
    # two lines: the whole text and each line
    assert pieces_of("Chào bạn\n" + SCAM) == ["Chào bạn\n" + SCAM, "Chào bạn", SCAM]


def test_scam_in_the_middle_is_found():
    w = predict_windows(diluting, "\n".join([*CHAT[:18], SCAM, *CHAT[18:]]))
    assert w.excerpt == SCAM and w.result.scam_probability == 1.0


def test_single_message_has_no_excerpt():
    w = predict_windows(diluting, SCAM)
    assert w.windows == 1 and w.excerpt is None and w.result.scam_probability == 1.0


def test_api_reports_the_flagged_piece(client, monkeypatch):
    from app.main import app

    clf = app.state.resources.classifier
    monkeypatch.setattr(clf, "predict", diluting)
    text = "\n".join([*CHAT, "Chúc mừng bạn trúng thưởng, nạp 50k phí nhận quà tại https://qua-tang-abc.top"])
    r = client.post("/v1/analyze", json={"platform": "messenger", "text": text})
    body = r.json()
    t = body["text_report"]
    assert t["windows"] > 1 and t["flagged_excerpt"].endswith("nhận quà tại urltoken")
    assert "https://" not in t["flagged_excerpt"] and t["scam_probability"] == 1.0
    assert body["risk_level"] != "safe"


def test_api_short_message_is_scored_whole(client):
    t = client.post("/v1/analyze", json={"text": "Mình nạp 100k vào ví giúp bạn nhé"}).json()["text_report"]
    assert t["windows"] == 1 and t["flagged_excerpt"] is None


# ---------- link report: unknown sites are not shown as checked ----------

def test_link_verified_only_for_trusted_sites(client):
    body = client.post("/v1/analyze", json={
        "text": "xem https://vnexpress.net/abc và https://qua-tang-abc.xyz/nhan",
    }).json()
    by_domain = {link["domain"]: link for link in body["link_report"]}
    assert by_domain["vnexpress.net"]["verified"] is True
    unknown = by_domain["qua-tang-abc.xyz"]
    assert unknown["verified"] is False
    # a weak flag is explained on the card even when it does not make the link "suspicious"
    assert "URL_SUSPICIOUS_TLD" in {r["code"] for r in unknown["reasons"]}


def test_harmless_chat_is_not_lifted_by_its_noisiest_line():
    noise = {"ok": 0.3, "haha": 0.35}

    def noisy(text: str) -> TextResult:
        p = max((noise.get(ln, 0.1) for ln in text.splitlines()), default=0.1)
        return TextResult(p, "none", 1 - p)

    w = predict_windows(noisy, "\n".join(["ok", "haha", *CHAT[:10]]))
    assert w.excerpt is None and w.result.scam_probability == 0.1 and w.result.category == "none"
