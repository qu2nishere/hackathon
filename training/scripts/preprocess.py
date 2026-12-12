"""Thin wrapper around server/app/services/preprocess.py (single source of truth).

Ensures training and server inference ALWAYS use the exact same preprocessing logic.
Also normalizes external SMS dataset placeholders ([PHONE], [BANK_ACC], [MONEY], [URL])
into server's canonical tokens (phonetoken, accounttoken, moneytoken, urltoken).
"""

from __future__ import annotations

import re

import _paths  # noqa: F401 - adds <repo>/server to sys.path
from app.services.preprocess import (
    PREPROCESS_VERSION,
    URL_RE,
    clean_text,
    remove_diacritics,
)

_EXTERNAL_TOKEN_MAP = {
    "[URL]": " urltoken ",
    "[LINK]": " urltoken ",
    "[PHONE]": " phonetoken ",
    "[TEL]": " phonetoken ",
    "[BANK_ACC]": " accounttoken ",
    "[ACCOUNT]": " accounttoken ",
    "[MONEY]": " moneytoken ",
    # Neutral natural replacements for SMS-only placeholders so models do not
    # overfit on SMS anonymization artifacts absent in live chat messages.
    "[NUMBER]": " 1234 ",
    "[TIME]": " 10:00 ",
    "[DATE]": " 12/12 ",
    "[NAME]": " bạn ",
    "[POINT]": " 100 ",
    "[EMAIL]": " email ",
}

_EXTERNAL_TOKEN_RE = re.compile(
    "|".join(re.escape(k) for k in _EXTERNAL_TOKEN_MAP),
    flags=re.IGNORECASE,
)


def has_url(text: str) -> int:
    """Return 1 if raw text contains a URL or URL placeholder, else 0."""
    if not text:
        return 0
    low = text.lower()
    if "[url]" in low or "[link]" in low or "urltoken" in low:
        return 1
    return 1 if URL_RE.search(text) else 0


def preprocess(text: str, segment: bool = False) -> str:
    """Normalize text using server's clean_text() as the single source of truth."""
    if not isinstance(text, str) or not text.strip():
        return ""
    normalized = _EXTERNAL_TOKEN_RE.sub(
        lambda m: _EXTERNAL_TOKEN_MAP[m.group(0).upper()],
        text,
    )
    return clean_text(normalized, segment=segment)


def strip_accents(text: str) -> str:
    """Remove Vietnamese diacritics using server's remove_diacritics()."""
    return remove_diacritics(text or "")


__all__ = ["PREPROCESS_VERSION", "has_url", "preprocess", "strip_accents"]
