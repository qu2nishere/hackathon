import pytest

from app.services.preprocess import clean_ocr_text


@pytest.mark.parametrize(("lines", "expected"), [
    (["THU NHAP 5OOK/NGAY", "DAT COC 2OOK"], "THU NHAP 500K/NGAY. DAT COC 200K."),
    (["Liên hệ Zalo: 09O1234567"], "Liên hệ Zalo: 0901234567."),
    (["Lương l5tr/tháng"], "Lương 15tr/tháng."),
    (["Giá 1.5OO.OOOđ"], "Giá 1.500.000đ."),
])
def test_fix_digit_lookalikes(lines, expected):
    assert clean_ocr_text(lines) == expected


@pytest.mark.parametrize("word", [
    "So sánh giá", "lo lắng", "Bi bo", "Mã giảm giá SALE50", "Giờ mở cửa 7h-22h",
])
def test_normal_words_untouched(word):
    assert clean_ocr_text([word]) == word + "."


def test_drop_empty_and_duplicate_lines():
    lines = ["", "  ", "DAT COC 2OOK", "dat coc 2ook", "Nhận việc ngay!"]
    assert clean_ocr_text(lines) == "DAT COC 200K. Nhận việc ngay!"


def test_collapse_spaces_and_keep_punctuation():
    assert clean_ocr_text(["Đặt cọc   200k  nhận việc ngay!"]) == "Đặt cọc 200k nhận việc ngay!"


def test_empty_input():
    assert clean_ocr_text([]) == ""


def test_wrapped_sentence_is_joined_without_a_full_stop():
    lines = ["Bạn vui lòng chuyển", "khoản phí hồ sơ", "Liên hệ ngay"]
    assert clean_ocr_text(lines) == "Bạn vui lòng chuyển khoản phí hồ sơ. Liên hệ ngay."


@pytest.mark.parametrize(("line", "expected"), [
    ("Truy cập https:ll abc.top", "Truy cập https://abc.top."),
    ("https:[labc.top", "https://abc.top."),
    ("http:/zalo.me/g/abc", "http://zalo.me/g/abc."),
    ("https://abc.top/x", "https://abc.top/x."),
])
def test_link_scheme_is_repaired(line, expected):
    assert clean_ocr_text([line]) == expected


def test_link_split_over_two_lines_is_rejoined():
    lines = ["Truy cập https:ll", "abc.top/vn để đổi quà"]
    assert clean_ocr_text(lines) == "Truy cập https://abc.top/vn để đổi quà."
