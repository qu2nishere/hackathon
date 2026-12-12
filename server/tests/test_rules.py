import pytest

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


def asks_otp(text):
    return any(h.decisive for h in evaluate_rules(text))


@pytest.mark.parametrize("text", [
    "Bạn đọc giúp mình mã OTP vừa gửi về máy với, mình gửi nhầm số",
    "Gửi mã OTP cho mình nhé",
    "gui giup em ma xac nhan voi",
    "Có mã về máy thì chụp mã xác thực gửi qua cho anh",
    "Chị cho em xin mã OTP với ạ",
    "Đọc mã ОТР cho em với",
])
def test_asking_for_otp_is_decisive(text):
    assert asks_otp(text)


@pytest.mark.parametrize("text", [
    "Ma OTP cua ban la 482913, hieu luc 5 phut. KHONG cung cap ma nay cho bat ky ai",
    "Ngân hàng không bao giờ yêu cầu khách đọc mã OTP cho nhân viên",
    "Mẹ đừng đọc mã OTP cho anh nào gọi tới nhé",
    "Để em gửi mã OTP cho anh",
    "Mình chưa nhận được mã OTP",
    "Công an khuyến cáo: tuyệt đối không gửi mã xác thực cho người lạ",
    "App bắt nhập mã OTP mỗi lần đăng nhập, phiền ghê",
])
def test_otp_notice_is_not_decisive(text):
    assert not asks_otp(text)
