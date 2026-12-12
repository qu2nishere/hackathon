import asyncio
import csv
import ipaddress
import logging
import re
from dataclasses import dataclass
from datetime import datetime
from functools import lru_cache
from pathlib import Path
from urllib.parse import urljoin, urlsplit

import httpx
import tldextract
from cachetools import TTLCache
from rapidfuzz.distance import OSA

from app.config import Settings
from app.schemas import UrlAnalysis
from app.services.preprocess import CONFUSABLES, remove_diacritics

log = logging.getLogger("scamshield.url")
DATA = Path(__file__).resolve().parent.parent / "data"
GSB_URL = "https://safebrowsing.googleapis.com/v4/threatMatches:find"

SCORES: dict[str, float] = {
    "BLACKLISTED": 1.0, "SAFE_BROWSING": 1.0, "HOMOGRAPH": 1.0, "TYPOSQUAT": 0.7, "BRAND_HINT": 0.35,
    "PUNYCODE": 0.4, "IP_HOST": 0.4, "SHORTENER": 0.1, "SUSPICIOUS_TLD": 0.15, "NEW_DOMAIN": 0.25,
    "APK_DOWNLOAD": 0.5, "NO_HTTPS": 0.05, "MANY_SUBDOMAINS": 0.15, "INVALID_URL": 0.3,
}
SUSPICIOUS_TLDS = {"xyz", "top", "click", "icu", "vip", "cc", "tk", "ml", "ga", "cf", "gq", "buzz", "shop",
                   "online", "site", "live", "rest", "fun", "monster", "cfd", "lat", "sbs", "cyou", "bond"}
PHISH_WORDS = ("login", "verify", "secure", "update", "xac-minh", "xacminh", "dang-nhap", "dangnhap",
               "confirm", "account", "khieu-nai", "nhan-qua")
DANGEROUS_EXT = (".apk", ".exe", ".scr", ".bat", ".msi", ".xapk")
# Words that turn a weak brand match into an impersonation (checked in the host name only)
BAIT_RE = re.compile(
    r"xac-?minh|xac-?thuc|dang-?nhap|log-?in|verify|secure|nhan-?qua|qua-?tang|trung-?thuong|khuyen-?mai"
    r"|uu-?dai|hoan-?tien|ho-?tro|cskh|hoan-?thue|khoa-?the|mo-?khoa|cap-?nhat|update|support|tuyen-?dung|bank"
)
LEET = str.maketrans({"0": "o", "1": "l", "3": "e", "4": "a", "5": "s"})
_LOOKALIKE = str.maketrans({**CONFUSABLES, "һ": "h", "ɡ": "g", "ı": "i", "ո": "n", "ԍ": "g"})
DOMAIN_LIST = "ten_mien_tin_nhiem.csv"
# Free page builders missing from the private part of the public suffix list
SITE_BUILDERS = frozenset({"weebly.com", "wordpress.com", "wixsite.com", "linktr.ee", "telegra.ph",
                           "notion.site", "jotform.com", "typeform.com"})
MAP_HOSTS = frozenset({"maps.app.goo.gl"})  # short link, but it only opens Google Maps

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
    try:
        host = urlsplit(s).hostname
    except ValueError:  # e.g. "http://[::1"
        return None
    return s if host and "." in host else None


def _to_analysis(url: str, final: str, domain: str, flags: dict[str, float], age: int | None) -> UrlAnalysis:
    hard = "BLACKLISTED" in flags or "SAFE_BROWSING" in flags
    score = 0.0 if ("WHITELISTED" in flags and not hard) else min(1.0, sum(flags.values()))
    return UrlAnalysis(url=url, final_url=final, domain=domain, risk_level=level_of(score),
                       risk_score=round(score, 3), flags=sorted(flags), domain_age_days=age)


def level_of(score: float) -> str:
    return "dangerous" if score >= 0.6 else "suspicious" if score >= 0.3 else "safe"


@dataclass(frozen=True)
class DomainList:
    """Content of ten_mien_tin_nhiem.csv (columns explained in document/link_filter.md)."""

    official: frozenset[str]  # verified owner, only the owner publishes there
    open_platforms: frozenset[str]  # verified owner, but anyone can publish (t.me, facebook.com...)
    popular: frozenset[str]  # well known: not trusted, only protected from brand false alarms
    strong_brands: frozenset[str]  # a foreign domain using this name is an impersonation
    weak_brands: frozenset[str]  # short, common or international names: need a second signal


@lru_cache
def load_domain_list() -> DomainList:
    sets: dict[str, set[str]] = {k: set() for k in DomainList.__dataclass_fields__}
    with (DATA / DOMAIN_LIST).open(encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            if row["muc"] == "chinh_thuc":
                sets["open_platforms" if row["nguoi_dung_tu_dang"] == "1" else "official"].add(row["domain"])
            elif row["muc"] == "pho_bien":
                sets["popular"].add(row["domain"])
            sets["strong_brands"].update(row["thuong_hieu"].split())
            sets["weak_brands"].update(row["thuong_hieu_yeu"].split())
    return DomainList(**{k: frozenset(v) for k, v in sets.items()})


def _unicode_host(host: str) -> str:
    """Decode xn-- labels so that lookalike letters can be compared."""
    labels = []
    for label in host.split("."):
        try:
            labels.append(label.encode("ascii").decode("idna") if label.startswith("xn--") else label)
        except UnicodeError:
            labels.append(label)
    return ".".join(labels)


def _tokens(label: str) -> set[str]:
    return {t for t in re.split(r"[.\-_]", label) if t}


def _one_typo(brand: str, token: str) -> bool:
    # Same first letter: otherwise "credit" matches mcredit and "finance" matches binance
    return brand[0] == token[0] and OSA.distance(brand, token, score_cutoff=1) <= 1


class UrlChecker:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.domains = load_domain_list()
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
        # Only government bodies can register .gov.vn
        if domain in self.domains.official or host.endswith(".gov.vn"):
            flags["WHITELISTED"] = 0.0
            return flags, domain
        if parts.path.lower().endswith(DANGEROUS_EXT):
            flags["APK_DOWNLOAD"] = SCORES["APK_DOWNLOAD"]
        if domain in self.domains.open_platforms:
            flags["OPEN_PLATFORM"] = 0.0
            return flags, domain

        try:
            if not ipaddress.ip_address(host).is_global:  # home router, localhost: nothing to impersonate
                return flags, domain
            flags["IP_HOST"] = SCORES["IP_HOST"]
        except ValueError:
            pass
        if "xn--" in host:
            flags["PUNYCODE"] = SCORES["PUNYCODE"]
        popular = domain in self.domains.popular
        tld = domain.rsplit(".", 1)[-1] if "." in domain else ""
        if tld in SUSPICIOUS_TLDS and not popular:
            flags["SUSPICIOUS_TLD"] = SCORES["SUSPICIOUS_TLD"]
        brand_flag = self._brand_flag(host, popular, "SUSPICIOUS_TLD" in flags)
        if brand_flag:
            flags[brand_flag] = SCORES[brand_flag.partition(":")[0]]
        if parts.scheme == "http":
            flags["NO_HTTPS"] = SCORES["NO_HTTPS"]
        if host.count(".") >= 4 or any(w in url.lower() for w in PHISH_WORDS):
            flags["MANY_SUBDOMAINS"] = SCORES["MANY_SUBDOMAINS"]
        return flags, domain

    def is_known_safe(self, url: str) -> bool:
        """The site is in the domain list and the static scan found nothing. Short links are excluded
        because the target is hidden, free hosting because anyone can build a fake page there."""
        result = self.scan([url])[0]
        if result.risk_level != "safe":
            return False
        if "WHITELISTED" in result.flags:
            return True
        host = (urlsplit(result.url).hostname or "").lower()
        if host in MAP_HOSTS:
            return True
        if result.domain in self.shorteners or result.domain in SITE_BUILDERS or host == "sites.google.com":
            return False
        if _extract(host, include_psl_private_domains=True).is_private:  # x.vercel.app, x.github.io
            return False
        return result.domain in self.domains.open_platforms or result.domain in self.domains.popular

    def _brand_flag(self, host: str, popular: bool, bad_tld: bool) -> str | None:
        """HOMOGRAPH / TYPOSQUAT: clear impersonation. BRAND_HINT: brand name without other evidence."""
        ext = _extract(host)
        # On a popular site only the subdomain part is chosen by its users (vietcombank.github.io)
        label = ext.subdomain if popular else f"{ext.subdomain}.{ext.domain}".strip(".")
        shown = _unicode_host(label)
        plain = remove_diacritics(shown.translate(_LOOKALIKE))
        leet = plain.translate(LEET).replace("rn", "m").replace("vv", "w")
        if ".gov.vn." in f".{host}":  # dichvucong.gov.vn.abc.com is not a government site
            return "TYPOSQUAT:gov.vn"
        tokens = _tokens(plain) | _tokens(leet)
        strong = self._match_strong(tokens)
        weak = None if popular else self._match_weak(tokens)
        if plain != shown and (strong or weak):
            return f"HOMOGRAPH:{strong or weak}"
        if strong:
            return f"TYPOSQUAT:{strong}"
        if not weak:
            return None
        disguised = len(weak) >= 5 and weak in _tokens(leet) - _tokens(plain)  # faceb00k, paypa1
        if disguised or bad_tld or BAIT_RE.search(leet.replace(weak, "", 1)):
            return f"TYPOSQUAT:{weak}"
        return f"BRAND_HINT:{weak}"

    def _match_strong(self, tokens: set[str]) -> str | None:
        # Longest first: report shopeepay rather than shopee
        for brand in sorted(self.domains.strong_brands, key=lambda b: (-len(b), b)):
            for t in tokens:
                if t == brand or (len(brand) >= 5 and t.startswith(brand)):
                    return brand
                if len(brand) >= 7 and (brand in t or _one_typo(brand, t)):
                    return brand
        return None

    def _match_weak(self, tokens: set[str]) -> str | None:
        for brand in sorted(self.domains.weak_brands, key=lambda b: (-len(b), b)):
            for t in tokens:
                if t == brand or t == f"{brand}bank":
                    return brand
                if len(brand) >= 5 and (t.startswith(brand) or t.endswith(brand)):
                    return brand
                if len(brand) >= 7 and _one_typo(brand, t):
                    return brand
        return None

    def scan(self, urls: list[str]) -> list[UrlAnalysis]:
        """First filter layer: static rules only, no network, well under a millisecond per link."""
        results = []
        for raw in dict.fromkeys(urls):
            url = normalize_url(raw)
            flags, domain = self.static_flags(url) if url else ({"INVALID_URL": SCORES["INVALID_URL"]}, "")
            results.append(_to_analysis(raw if url is None else url, url or raw, domain, flags, None))
        return results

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
        decided = not flags.keys().isdisjoint({"WHITELISTED", "OPEN_PLATFORM"}) or sum(flags.values()) >= 0.6
        if net and self.settings.whois_enabled and not decided:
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
            results.append(_to_analysis(url, final, domain, flags, age))
        return results
