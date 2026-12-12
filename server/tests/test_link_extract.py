import pytest

from app.services.link_extract import extract_links, merge_links


@pytest.mark.parametrize(("text", "expected"), [
    ("vào vietcombank-xacminh.top nhé", ["https://vietcombank-xacminh.top"]),
    ("vào vietcombank[.]top nhé", ["https://vietcombank.top"]),
    ("vào vietcombank(.)top nhé", ["https://vietcombank.top"]),
    ("vào vietcombank . top nhé", ["https://vietcombank.top"]),
    ("vào vietcombank dot top/login nhé", ["https://vietcombank.top/login"]),
    ("hxxp://evil.top/a", ["http://evil.top/a"]),
    ("vào ｅｖｉｌ．ｔｏｐ nhé", ["https://evil.top"]),
    ("vào evil\u200b.top nhé", ["https://evil.top"]),
    ("https://shopee.vn/abc?x=1).", ["https://shopee.vn/abc?x=1"]),
    ("link: bit.ly/3abc", ["https://bit.ly/3abc"]),
])
def test_extract(text, expected):
    assert extract_links(text) == expected


def test_unicode_domain_becomes_punycode_not_truncated():
    [url] = extract_links("vào vietcombаnk.com nhé")  # 'а' là chữ Cyrillic
    assert url.startswith("https://xn--") and url.endswith(".com")
    assert "nk.com" not in url.replace("xn--", "")[:12]


@pytest.mark.parametrize("text", [
    "mail cho mình a@gmail.com nha", "nạp 1.5tr", "giá 10.000.000đ", "gửi file.txt", "ok . Mai gặp",
])
def test_no_false_links(text):
    assert extract_links(text) == []


def test_merge_dedupes_client_and_text_links():
    merged = merge_links(["https://evil.top/"], "vào evil.top nhé, hoặc other.xyz")
    assert merged == ["https://evil.top/", "https://other.xyz"]


def test_merge_treats_http_and_https_as_same_link():
    assert merge_links(["http://shopee-quatang.xyz/qua"], "xem shopee-quatang.xyz/qua") == ["http://shopee-quatang.xyz/qua"]


def test_punycode_domain_is_flagged(url_checker):
    [url] = extract_links("vào vietcombаnk.com nhé")
    flags, _ = url_checker.static_flags(url)
    assert "PUNYCODE" in flags
