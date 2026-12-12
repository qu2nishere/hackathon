"""Tiền xử lý văn bản tiếng Việt. Bản DUY NHẤT — training import file này.
Đổi logic ở đây PHẢI tăng PREPROCESS_VERSION và huấn luyện lại model."""

import re
import unicodedata

PREPROCESS_VERSION = "1"

URL_RE = re.compile(
    r"(?:https?://|www\.)\S+"
    r"|\b(?:[a-z0-9-]+\.)+(?:com|vn|net|org|xyz|top|info|io|me|cc|vip|shop|online|site|link|click|icu|live|app|tk|ml)"
    r"(?:/\S*)?",
    re.IGNORECASE,
)
MONEY_RE = re.compile(
    r"\b\d+(?:[.,]\d+)*\s?(?:k|tr|triệu|trieu|củ|cu|đ|đồng|dong|vnd|vnđ|usd|\$)(?=\W|$)", re.IGNORECASE
)
PHONE_RE = re.compile(
    r"(?<!\d)(?:\+?84[\s.-]?|0)(?:[35789](?:[\s.-]?\d){8}|2\d(?:[\s.-]?\d){7,8})(?!\d)"
)
ACCOUNT_RE = re.compile(r"(?<!\d)\d{8,16}(?!\d)")
EMOJI_REPEAT_RE = re.compile(r"([\U0001F300-\U0001FAFF☀-➿])\1+")
SPACE_RE = re.compile(r"\s+")

TEENCODE = {
    "ko": "không", "k": "không", "hok": "không", "kh": "không", "khong": "không",
    "dc": "được", "đc": "được", "ck": "chuyển khoản", "stk": "số tài khoản", "tk": "tài khoản",
    "ae": "anh em", "j": "gì", "ntn": "như thế nào", "bn": "bao nhiêu", "mn": "mọi người",
    "sdt": "số điện thoại", "sđt": "số điện thoại", "cmnd": "chứng minh nhân dân",
    "cccd": "căn cước công dân", "ctv": "cộng tác viên", "nhe": "nhé", "vs": "với",
}
_TEEN_PATTERN = "|".join(map(re.escape, sorted(TEENCODE, key=len, reverse=True)))
_TEEN_RE = re.compile(rf"(?<!\w)({_TEEN_PATTERN})(?!\w)")


def remove_diacritics(text: str) -> str:
    text = unicodedata.normalize("NFD", text)
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    return text.replace("đ", "d").replace("Đ", "D")


def mask_entities(text: str) -> str:
    text = URL_RE.sub(" urltoken ", text)
    text = MONEY_RE.sub(" moneytoken ", text)
    text = PHONE_RE.sub(" phonetoken ", text)
    return ACCOUNT_RE.sub(" accounttoken ", text)


def expand_teencode(text: str) -> str:
    return _TEEN_RE.sub(lambda m: TEENCODE[m.group(1)], text)


def segment_words(text: str) -> str:
    """Tách từ cho PhoBERT (nối từ ghép bằng '_')."""
    try:
        from pyvi import ViTokenizer

        return ViTokenizer.tokenize(text)
    except ImportError:  # pragma: no cover
        from underthesea import word_tokenize

        return word_tokenize(text, format="text")


def clean_text(text: str, segment: bool = False) -> str:
    text = unicodedata.normalize("NFC", text or "").lower()
    text = mask_entities(text)
    text = expand_teencode(text)
    text = EMOJI_REPEAT_RE.sub(r"\1", text)
    text = SPACE_RE.sub(" ", text).strip()
    return segment_words(text) if segment and text else text
