"""Tiền xử lý văn bản tiếng Việt. Bản DUY NHẤT — training import file này.
Đổi logic ở đây PHẢI tăng PREPROCESS_VERSION và huấn luyện lại model."""

import re
import unicodedata

PREPROCESS_VERSION = "2"  # 2: thêm chuẩn hoá chống lách (NFKC, ký tự vô hình, confusables)

# ---------------------------------------------------------------------------
# Chuẩn hoá chống lách — bước đầu tiên của mọi xử lý văn bản ở server
# ---------------------------------------------------------------------------
INVISIBLE_RE = re.compile("[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]")

# Chữ Cyrillic / Greek trông giống chữ Latin (bổ sung khi gặp ca mới)
CONFUSABLES = {
    # Cyrillic thường
    "а": "a", "в": "b", "е": "e", "ё": "e", "і": "i", "ј": "j", "к": "k", "м": "m", "н": "h", "о": "o",
    "р": "p", "с": "c", "т": "t", "у": "y", "х": "x", "ѕ": "s", "ԁ": "d", "ԛ": "q", "ԝ": "w", "ӏ": "l",
    # Cyrillic hoa
    "А": "A", "В": "B", "Е": "E", "Ё": "E", "І": "I", "Ј": "J", "К": "K", "М": "M", "Н": "H", "О": "O",
    "Р": "P", "С": "C", "Т": "T", "У": "Y", "Х": "X", "Ѕ": "S", "Ԁ": "D", "Ԛ": "Q", "Ԝ": "W",
    # Greek
    "α": "a", "β": "b", "ε": "e", "ι": "i", "κ": "k", "ν": "v", "ο": "o", "ρ": "p", "τ": "t", "υ": "u",
    "χ": "x", "Α": "A", "Β": "B", "Ε": "E", "Ζ": "Z", "Η": "H", "Ι": "I", "Κ": "K", "Μ": "M", "Ν": "N",
    "Ο": "O", "Ρ": "P", "Τ": "T", "Υ": "Y", "Χ": "X",
}
_WORD_RE = re.compile(r"\w+")


def _is_latin(ch: str) -> bool:
    return unicodedata.name(ch, "").startswith("LATIN")


def _fold_confusables(word: str, latin_context: bool) -> str:
    """Từ trộn chữ Latin với chữ trông giống Latin → luôn đổi (vd 'OТP').
    Từ gồm toàn chữ trông giống Latin (vd 'ОТР') → chỉ đổi khi cả tin nhắn chủ yếu là chữ Latin,
    để văn bản tiếng Nga / Hy Lạp thật không bị phá."""
    if not any(ch in CONFUSABLES for ch in word):
        return word
    letters = [ch for ch in word if ch.isalpha()]
    mixed = any(_is_latin(ch) for ch in letters)
    if mixed or (latin_context and all(ch in CONFUSABLES for ch in letters)):
        return "".join(CONFUSABLES.get(ch, ch) for ch in word)
    return word


def _is_latin_context(text: str) -> bool:
    letters = [ch for ch in text if ch.isalpha()]
    latin = sum(1 for ch in letters if _is_latin(ch))
    return bool(letters) and latin * 2 >= len(letters)


def normalize_text(text: str, fold_confusables: bool = True) -> str:
    """NFKC (full-width, chữ toán học → chữ thường) → xoá ký tự vô hình → đổi confusables.
    Giữ nguyên hoa/thường và dấu tiếng Việt. fold_confusables=False dùng khi trích link,
    để không biến tên miền giả mạo (vietcombаnk.com) thành tên miền thật."""
    text = unicodedata.normalize("NFKC", text or "")
    text = INVISIBLE_RE.sub("", text)
    if fold_confusables:
        latin_context = _is_latin_context(text)
        text = _WORD_RE.sub(lambda m: _fold_confusables(m.group(0), latin_context), text)
    return text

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
    text = unicodedata.normalize("NFC", normalize_text(text)).lower()
    text = mask_entities(text)
    text = expand_teencode(text)
    text = EMOJI_REPEAT_RE.sub(r"\1", text)
    text = SPACE_RE.sub(" ", text).strip()
    return segment_words(text) if segment and text else text


# ---------------- Chữ OCR (chỉ dùng cho ảnh, KHÔNG gọi trong clean_text) ----------------
# Letters OCR confuses with digits inside a number
_DIGIT_LOOKALIKE = str.maketrans({
    "O": "0", "o": "0", "D": "0", "Q": "0", "l": "1", "I": "1", "|": "1", "i": "1",
    "S": "5", "s": "5", "B": "8", "Z": "2", "z": "2", "g": "9",
})
# Number-like token: digits, lookalike letters and separators (5OOK, 09O1234567, l5tr)
_NUMLIKE_RE = re.compile(
    r"(?<![\w])([0-9OoDQlIi|SsBZzg][0-9OoDQlIi|SsBZzg.,]*)(?=[kK]|tr|TR|Tr|đ|Đ|d|D|[^\w]|$)"
)
# "https://" is often read as "https:ll", "https:[l" or "https:/"
_OCR_SCHEME_RE = re.compile(r"\b(https?)\s?[:;]\s?(?://|[lI|\[\]]{2}|[\[\]|]/|/)\s?", re.IGNORECASE)


def _fix_number(token: str) -> str:
    """Only fix tokens that are clearly numbers: they start with a digit, or have at least as many digits
    as lookalike letters. Plain words such as "So", "lo", "Bi" stay unchanged."""
    digits = sum(ch.isdigit() for ch in token)
    lookalikes = sum(1 for ch in token if not ch.isdigit() and ch not in ".,")
    if digits and (token[0].isdigit() or digits >= lookalikes):
        return token.translate(_DIGIT_LOOKALIKE)
    return token


def clean_ocr_text(lines: list[str]) -> str:
    """Join OCR lines into one text for the rules and the model.

    Drops empty and repeated lines, fixes digits (5OOK -> 500K) and link schemes (https:ll -> https://).
    Lines are joined with ". " except when the next one starts in lowercase (a wrapped sentence, usual in
    chat bubbles) or when a link continues on the next line."""
    seen: set[str] = set()
    text = ""
    for raw in lines:
        line = SPACE_RE.sub(" ", unicodedata.normalize("NFC", raw or "")).strip()
        if len(line) < 2 or line.lower() in seen:
            continue
        seen.add(line.lower())
        line = _OCR_SCHEME_RE.sub(r"\1://", line)
        line = _NUMLIKE_RE.sub(lambda m: _fix_number(m.group(1)), line)
        if text.endswith("://"):
            text += line
        elif text:
            text += (" " if line[0].islower() or text[-1] in ".!?:;," else ". ") + line
        else:
            text = line
    return text if not text or text[-1] in ".!?:;," else text + "."
