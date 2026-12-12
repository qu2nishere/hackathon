def test_typosquat_and_tld(url_checker):
    flags, domain = url_checker.static_flags("http://vietcornbank-xacminh.top/login")
    assert domain == "vietcornbank-xacminh.top"
    assert "TYPOSQUAT:vietcombank" in flags and "SUSPICIOUS_TLD" in flags and "NO_HTTPS" in flags


def test_official_domain_whitelisted(url_checker):
    flags, _ = url_checker.static_flags("https://shopee.vn/abc")
    assert "WHITELISTED" in flags and not any(f.startswith("TYPOSQUAT") for f in flags)


def test_punycode_and_apk(url_checker):
    flags, _ = url_checker.static_flags("https://xn--vietcmbank-abc.com/app.apk")
    assert "PUNYCODE" in flags and "APK_DOWNLOAD" in flags


async def test_check_many_offline(url_checker):
    [r] = await url_checker.check_many(["shopee-quatang.xyz"])
    assert r.risk_level == "dangerous" and "BLACKLISTED" in r.flags
