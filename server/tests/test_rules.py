from app.services.rules import evaluate_rules


def codes(text, links=False):
    return {h.code for h in evaluate_rules(text, links)}


def test_otp_request():
    assert "RULE_OTP_REQUEST" in codes("Bạn đọc giúp mình mã OTP vừa gửi về máy với")


def test_job_offer():
    assert "RULE_JOB_OFFER" in codes("Tuyển CTV làm nhiệm vụ, nạp 200k nhận hoa hồng 30%")


def test_borrow():
    assert "RULE_BORROW" in codes("em ck giúp chị 3tr nha, tối chị gửi lại liền")


def test_normal_message_has_no_strong_rule():
    assert codes("Chiều nay 5h đi ăn lẩu không mày") == set()


def test_bank_notification_not_impersonation():
    assert "RULE_IMPERSONATION" not in codes("TK 1234xxx890 +2,000,000VND luc 10:15. SD: 5,430,000VND")
