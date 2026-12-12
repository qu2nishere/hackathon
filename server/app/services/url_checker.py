import asyncio
import ipaddress
import json
import logging
import re
from datetime import datetime
from pathlib import Path
from urllib.parse import urljoin, urlsplit

import httpx
import tldextract
from cachetools import TTLCache
from rapidfuzz import fuzz

from app.config import Settings
from app.schemas import UrlAnalysis

log = logging.getLogger("scamshield.url")
DATA = Path(__file__).resolve().parent.parent / "data"
GSB_URL = "https://safebrowsing.googleapis.com/v4/threatMatches:find"

SCORES: dict[str, float] = {
    "BLACKLISTED": 1.0, "SAFE_BROWSING": 1.0, "TYPOSQUAT": 0.5, "PUNYCODE": 0.4, "IP_HOST": 0.4,
    "SHORTENER": 0.1, "SUSPICIOUS_TLD": 0.15, "NEW_DOMAIN": 0.25, "APK_DOWNLOAD": 0.5, "NO_HTTPS": 0.05,
    "MANY_SUBDOMAINS": 0.15, "INVALID_URL": 0.3,
}
SUSPICIOUS_TLDS = {"xyz", "top", "click", "icu", "vip", "cc", "tk", "ml", "ga", "cf", "gq", "buzz", "shop",
                   "online", "site", "live", "rest", "fun", "monster"}
PHISH_WORDS = ("login", "verify", "secure", "update", "xac-minh", "xacminh", "dang-nhap", "dangnhap",
               "confirm", "account", "khieu-nai", "nhan-qua")
DANGEROUS_EXT = (".apk", ".exe", ".scr", ".bat", ".msi", ".xapk")
HOMOGLYPHS = str.maketrans({"0": "o", "1": "l", "3": "e", "5": "s", "@": "a"})

_extract = tldextract.TLDExtract(suffix_list_urls=())  # dùng danh sách hậu tố đóng gói sẵn, không gọi mạng


def _lines(name: str) -> set[str]:
    path = DATA / name
    if not path.exists():
        return set()
    return {ln.strip().lower() for ln in path.read_text(encoding="utf-8").splitlines()
            if ln.strip() and not ln.startswith("#")}


def registered_domain(host: str) -> str:
    ext = _extract(host)
    return getattr(ext, "top_domain_under_public_suffix", None) or ext.registered_domain or host


def normalize_url(raw: str) -> str | None:
    s = (raw or "").strip()
    if not s:
        return None
    if not re.match(r"^https?://", s, re.I):
        s = "https://" + s
    parts = urlsplit(s)
    return s if parts.hostname and "." in parts.hostname else None


def level_of(score: float) -> str:
    return "dangerous" if score >= 0.6 else "suspicious" if score >= 0.3 else "safe"


class UrlChecker:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.brands: dict[str, list[str]] = json.loads(
            (DATA / "brand_domains.json").read_text(encoding="utf-8")
        )
        self.official = {d for ds in self.brands.values() for d in ds}
        self.whitelist = _lines("whitelist_domains.txt") | self.official
        self.blacklist = _lines("blacklist_domains.txt")
        self.shorteners = _lines("shorteners.txt")
        self.http = httpx.AsyncClient(timeout=3.0, follow_redirects=False,
                                      headers={"User-Agent": "Mozilla/5.0 (ScamShield link check)"})
        self._age_cache: TTLCache[str, int | None] = TTLCache(maxsize=4096, ttl=86_400)

    async def aclose(self) -> None:
        await self.http.aclose()

    # ---------- Phần tĩnh (không gọi mạng) — viết test trước ----------
    def static_flags(self, url: str) -> tuple[dict[str, float], str]:
        parts = urlsplit(url)
        host = (parts.hostname or "").lower()
        domain = registered_domain(host)
        flags: dict[str, float] = {}

        if domain in self.blacklist or host in self.blacklist:
            flags["BLACKLISTED"] = SCORES["BLACKLISTED"]
        if domain in self.whitelist:
            flags["WHITELISTED"] = 0.0
            return flags, domain

        try:
            ipaddress.ip_address(host)
            flags["IP_HOST"] = SCORES["IP_HOST"]
        except ValueError:
            pass
        if "xn--" in host:
            flags["PUNYCODE"] = SCORES["PUNYCODE"]
        brand = self._typosquat_brand(host)
        if brand:
            flags[f"TYPOSQUAT:{brand}"] = SCORES["TYPOSQUAT"]
        tld = domain.rsplit(".", 1)[-1] if "." in domain else ""
        if tld in SUSPICIOUS_TLDS:
            flags["SUSPICIOUS_TLD"] = SCORES["SUSPICIOUS_TLD"]
        if parts.path.lower().endswith(DANGEROUS_EXT):
            flags["APK_DOWNLOAD"] = SCORES["APK_DOWNLOAD"]
        if parts.scheme == "http":
            flags["NO_HTTPS"] = SCORES["NO_HTTPS"]
        if host.count(".") >= 4 or any(w in url.lower() for w in PHISH_WORDS):
            flags["MANY_SUBDOMAINS"] = SCORES["MANY_SUBDOMAINS"]
        return flags, domain

    def _typosquat_brand(self, host: str) -> str | None:
        ext = _extract(host)
        label = f"{ext.subdomain}.{ext.domain}".strip(".").translate(HOMOGLYPHS).replace("rn", "m")
        tokens = [t for t in re.split(r"[.\-_]", label) if t]
        for brand in self.brands:
            if any(brand == t or (len(brand) >= 5 and brand in t) for t in tokens):
                return brand
            if len(brand) >= 5 and any(fuzz.ratio(brand, t) >= 85 for t in tokens):
                return brand
        return None

    # ---------- Phần gọi mạng ----------
    async def _is_public(self, host: str) -> bool:
        try:
            infos = await asyncio.get_running_loop().getaddrinfo(host, None)
        except OSError:
            return False
        return all(ipaddress.ip_address(i[4][0]).is_global for i in infos)

    async def _expand(self, url: str) -> str:
        """Mở link rút gọn an toàn: tối đa 5 bước, chặn IP nội bộ (chống SSRF), không chạy JS."""
        cur = url
        for _ in range(5):
            host = urlsplit(cur).hostname
            if not host or not await self._is_public(host):
                return cur
            try:
                r = await self.http.head(cur)
            except httpx.HTTPError:
                return cur
            loc = r.headers.get("location")
            if r.status_code in (301, 302, 303, 307, 308) and loc:
                cur = urljoin(cur, loc)
                continue
            return cur
        return cur

    async def _domain_age(self, domain: str) -> int | None:
        if domain in self._age_cache:
            return self._age_cache[domain]
        age = None
        try:
            import whois

            data = await asyncio.wait_for(asyncio.to_thread(whois.whois, domain), timeout=4)
            created = data.creation_date
            if isinstance(created, list):
                created = min(created)
            if isinstance(created, datetime):
                age = (datetime.now(created.tzinfo) - created).days
        except Exception:  # WHOIS hay lỗi với .vn — coi là tín hiệu phụ
            age = None
        self._age_cache[domain] = age
        return age

    async def _safe_browsing(self, urls: list[str]) -> set[str]:
        if not self.settings.gsb_api_key or not urls:
            return set()
        body = {
            "client": {"clientId": "scamshield", "clientVersion": "0.1.0"},
            "threatInfo": {
                "threatTypes": [
                    "MALWARE",
                    "SOCIAL_ENGINEERING",
                    "UNWANTED_SOFTWARE",
                    "POTENTIALLY_HARMFUL_APPLICATION",
                ],
                "platformTypes": ["ANY_PLATFORM"],
                "threatEntryTypes": ["URL"],
                "threatEntries": [{"url": u} for u in urls],
            },
        }
        try:
            r = await self.http.post(GSB_URL, params={"key": self.settings.gsb_api_key}, json=body)
            return {m["threat"]["url"] for m in r.json().get("matches", [])}
        except Exception:
            log.warning("safe_browsing_failed")
            return set()

    async def _check_one(self, raw: str) -> tuple[str, str, str, dict[str, float], int | None]:
        url = normalize_url(raw)
        if url is None:
            return raw, raw, "", {"INVALID_URL": SCORES["INVALID_URL"]}, None
        flags: dict[str, float] = {}
        final = url
        net = self.settings.network_checks
        if registered_domain(urlsplit(url).hostname or "") in self.shorteners:
            flags["SHORTENER"] = SCORES["SHORTENER"]
            if net:
                final = await self._expand(url)
        sflags, domain = self.static_flags(final)
        flags.update(sflags)
        age = None
        if net and self.settings.whois_enabled and "WHITELISTED" not in flags:
            age = await self._domain_age(domain)
            if age is not None and age < 30:
                flags["NEW_DOMAIN"] = SCORES["NEW_DOMAIN"]
        return url, final, domain, flags, age

    async def check_many(self, urls: list[str]) -> list[UrlAnalysis]:
        unique = list(dict.fromkeys(urls))[:10]
        checked = await asyncio.gather(*(self._check_one(u) for u in unique))
        gsb_hits = (
            await self._safe_browsing([c[1] for c in checked])
            if self.settings.network_checks
            else set()
        )
        results = []
        for url, final, domain, flags, age in checked:
            if final in gsb_hits:
                flags["SAFE_BROWSING"] = SCORES["SAFE_BROWSING"]
            hard = "BLACKLISTED" in flags or "SAFE_BROWSING" in flags
            score = 0.0 if ("WHITELISTED" in flags and not hard) else min(1.0, sum(flags.values()))
            results.append(UrlAnalysis(url=url, final_url=final, domain=domain, risk_level=level_of(score),
                                       risk_score=round(score, 3), flags=sorted(flags), domain_age_days=age))
        return results
