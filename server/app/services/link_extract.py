"""Trích link từ văn bản tin nhắn (server tự làm, client chỉ gửi href của thẻ <a>).

- Hỗ trợ tên miền chữ Unicode: vietcombаnk.com (а Cyrillic) → https://xn--...
  KHÔNG cắt thành tên miền khác.
- Nhận kiểu viết né: abc[.]xyz, abc(.)xyz, abc . xyz, abc dot xyz, hxxp://
- Chỉ giữ ứng viên có hậu tố tên miền công khai hợp lệ (tldextract) → loại 1.5tr, 10.000.000, file.txt…
"""

import re
from collections.abc import Callable
from urllib.parse import urlsplit, urlunsplit

import tldextract

from app.services.preprocess import normalize_text

MAX_LINKS = 10
_extract = tldextract.TLDExtract(suffix_list_urls=())  # danh sách hậu tố đóng gói sẵn, không gọi mạng

_DEFANG = [
    (re.compile(r"\bhxxps?(?=://)", re.IGNORECASE), lambda m: m.group(0).lower().replace("xx", "tt")),
    (re.compile(r"\s*[\[\(\{]\s*(?:\.|dot|chấm)\s*[\]\)\}]\s*", re.IGNORECASE), "."),
    (re.compile(r"(?<=[\w-])\s+(?:dot|chấm)\s+(?=\w)", re.IGNORECASE), "."),
    (re.compile(r"(?<=[\w-])\s+\.\s+(?=\w{2,})"), "."),
]
_URL_RE = re.compile(
    r"(?<![@\w.])((?:https?://)?(?:[\w-]+\.)+[\w-]{2,}(?::\d{1,5})?(?:[/?][^\s<>\"'`]*)?)", re.I
)
_TRAILING = ").,;:!?]}>\"'"


def _to_url(candidate: str) -> str | None:
    raw = candidate.rstrip(_TRAILING)
    if not re.match(r"^https?://", raw, re.IGNORECASE):
        raw = "https://" + raw
    try:
        parts = urlsplit(raw)
        host = (parts.hostname or "").lower()
        ascii_host = host.encode("idna").decode("ascii")
        port = parts.port
    except (ValueError, UnicodeError):
        return None
    ext = _extract(ascii_host)
    if not ext.suffix or not ext.domain:
        return None
    netloc = ascii_host + (f":{port}" if port else "")
    return urlunsplit((parts.scheme.lower(), netloc, parts.path, parts.query, ""))


def extract_links(text: str) -> list[str]:
    # NFKC + xoá ký tự vô hình, nhưng KHÔNG đổi confusables (giữ dấu vết giả mạo cho cờ PUNYCODE)
    t = normalize_text(text, fold_confusables=False)
    for pattern, repl in _DEFANG:
        t = pattern.sub(repl, t)
    out: list[str] = []
    for m in _URL_RE.finditer(t):
        url = _to_url(m.group(1))
        if url and url not in out:
            out.append(url)
        if len(out) >= MAX_LINKS:
            break
    return out


def remove_links(text: str, should_remove: Callable[[str], bool]) -> str:
    """Cut the links accepted by `should_remove` out of the text; everything else stays as it is."""
    def replace(m: re.Match[str]) -> str:
        candidate = m.group(1)
        url = _to_url(candidate)
        if url is None or not should_remove(url):
            return candidate
        return candidate[len(candidate.rstrip(_TRAILING)):]  # keep the punctuation after the link

    return _URL_RE.sub(replace, normalize_text(text, fold_confusables=False)).strip()


URL_TOKEN = "urltoken"  # noqa: S105 - the token clean_text() puts in place of a URL; the text model was trained with it
# A link, also written in the evasive forms of _DEFANG ("abc[.]xyz", "abc dot xyz", "abc . xyz", hxxp://).
_SEP = r"(?:\.|\s*[\[\(\{]\s*(?:\.|dot|chấm)\s*[\]\)\}]\s*|\s+(?:dot|chấm)\s+|\s+\.\s+)"
_ANY_URL_RE = re.compile(
    rf"(?<![@\w.])((?:h(?:tt|xx)ps?://)?(?:[\w-]+{_SEP})+[\w-]{{2,}}(?::\d{{1,5}})?(?:[/?][^\s<>\"'`]*)?)",
    re.IGNORECASE,
)


def mask_links(text: str, is_known_safe: Callable[[str], bool]) -> str:
    """Text for the model: every link becomes `urltoken`, well-known safe links are cut out.

    Finds the same links as extract_links (evasive spellings, any public suffix, Unicode domains), but
    only rewrites the link itself: ordinary words such as "chấm" or " . " between sentences stay as they
    are. Example: "truy cập ngay vào: https://abc.xyz" -> "truy cập ngay vào: urltoken"."""
    def replace(m: re.Match[str]) -> str:
        candidate = m.group(1)
        stripped = candidate.rstrip(_TRAILING)
        defanged = stripped
        for pattern, repl in _DEFANG:
            defanged = pattern.sub(repl, defanged)
        url = _to_url(defanged)
        if url is None:
            return candidate
        tail = candidate[len(stripped):]  # keep the punctuation after the link
        return tail if is_known_safe(url) else URL_TOKEN + tail

    return _ANY_URL_RE.sub(replace, normalize_text(text, fold_confusables=False)).strip()


def has_words(model_input: str) -> bool:
    """False when nothing but links (and punctuation) is left: there is no wording for the model to judge."""
    return any(ch.isalnum() for ch in model_input.replace(URL_TOKEN, ""))


def merge_links(client_links: list[str], text: str) -> list[str]:
    """Gộp href từ client với link server tự trích, bỏ trùng theo dạng đã chuẩn hoá."""
    merged: list[str] = []
    seen: set[str] = set()
    for raw in [*client_links, *extract_links(text)]:
        key = re.sub(r"^https?://", "", (_to_url(raw) or raw).lower()).rstrip("/")  # http và https coi là một
        if key not in seen:
            seen.add(key)
            merged.append(raw)
    return merged[:MAX_LINKS]
