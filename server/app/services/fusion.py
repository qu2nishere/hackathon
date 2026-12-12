from dataclasses import dataclass

from app.schemas import ImageAnalysis, Reason, UrlAnalysis
from app.services.rules import RuleHit
from app.services.text_classifier import TextResult
from app.services.url_checker import SCORES

# Trọng số & ngưỡng — PHẢI tinh chỉnh lại trên tập validation và ghi vào training/MODEL_CARD.md
W_TEXT, W_IMAGE, W_URL, W_RULES = 0.85, 0.7, 0.85, 0.5
T_SUSPICIOUS, T_DANGEROUS = 0.40, 0.75
# Chế độ rules-only (server chưa có model văn bản): luật là tín hiệu văn bản duy nhất nên được tính đủ
# trọng số, và hạ ngưỡng "đáng ngờ" để tin có dấu hiệu mạnh (đòi OTP, giả danh công an…) không bị bỏ qua.
# Không có model thì luật chỉ đẩy tới mức "đáng ngờ"; mức "nguy hiểm" vẫn cần link xấu hoặc model.
W_RULES_ONLY, T_SUSPICIOUS_RULES_ONLY = 1.0, 0.30

CATEGORY_LABEL = {
    "impersonation_bank": "giả danh ngân hàng", "impersonation_authority": "giả danh cơ quan chức năng",
    "impersonation_delivery": "giả danh giao hàng", "fake_job": "tuyển dụng giả", "investment": "đầu tư",
    "prize_scam": "trúng thưởng", "loan_scam": "cho vay", "borrow_money": "mượn tiền",
    "phishing_account": "đánh cắp tài khoản", "romance": "tình cảm", "shopping": "mua bán",
}

ADVICE = {
    "impersonation_bank": "Ngân hàng không bao giờ yêu cầu cung cấp OTP hay mật khẩu qua tin nhắn. "
                          "Hãy gọi tổng đài chính thức in trên thẻ.",
    "impersonation_authority": (
        "Cơ quan công an không làm việc, không yêu cầu chuyển tiền qua tin nhắn hay mạng xã hội."
    ),
    "impersonation_delivery": (
        "Chỉ thanh toán khi nhận hàng hoặc trong ứng dụng chính thức. Không bấm link lạ để 'xác nhận đơn'."
    ),
    "fake_job": "Công việc yêu cầu nạp tiền hoặc đặt cọc trước gần như chắc chắn là lừa đảo.",
    "investment": "Không có khoản đầu tư hợp pháp nào cam kết lợi nhuận cao và chắc chắn. Đừng chuyển tiền.",
    "prize_scam": "Không truy cập link và không chuyển bất kỳ khoản phí nào để nhận thưởng.",
    "loan_scam": "Không đóng phí trước khi được giải ngân. Chỉ vay ở tổ chức được cấp phép.",
    "borrow_money": "Hãy gọi điện trực tiếp (có video) để xác minh người quen trước khi chuyển tiền.",
    "phishing_account": "Không đăng nhập qua link lạ, không đọc mã OTP cho bất kỳ ai.",
    "other_scam": "Tin nhắn có dấu hiệu lừa đảo. Không chuyển tiền và không cung cấp thông tin cá nhân.",
}
SAFE_ADVICE = "Chưa phát hiện dấu hiệu lừa đảo. Vẫn nên cẩn trọng với mọi yêu cầu chuyển tiền."

URL_REASON = {
    "BLACKLISTED": ("URL_BLACKLISTED", "Tên miền '{d}' nằm trong danh sách lừa đảo đã biết"),
    "SAFE_BROWSING": ("URL_SAFE_BROWSING", "Google Safe Browsing cảnh báo '{d}' là trang độc hại"),
    "HOMOGRAPH": ("URL_HOMOGRAPH", "Tên miền '{d}' dùng ký tự lạ để giả mạo {b}"),
    "BRAND_HINT": ("URL_BRAND_HINT", "Tên miền '{d}' có tên {b} nhưng không phải trang chính thức đã biết"),
    "TYPOSQUAT": ("URL_TYPOSQUAT", "Tên miền '{d}' giả mạo thương hiệu {b}"),
    "PUNYCODE": ("URL_PUNYCODE", "Tên miền '{d}' dùng ký tự lạ để giả mạo"),
    "IP_HOST": ("URL_IP_HOST", "Link dùng địa chỉ IP thay vì tên miền"),
    "SHORTENER": ("URL_SHORTENER", "Link rút gọn che giấu địa chỉ thật"),
    "SUSPICIOUS_TLD": ("URL_SUSPICIOUS_TLD", "Đuôi tên miền của '{d}' thường bị dùng cho trang lừa đảo"),
    "NEW_DOMAIN": ("URL_NEW_DOMAIN", "Tên miền '{d}' mới được đăng ký {age} ngày"),
    "APK_DOWNLOAD": ("URL_APK_DOWNLOAD", "Link tải file cài đặt (.apk/.exe) — có thể là phần mềm độc hại"),
    "NO_HTTPS": ("URL_NO_HTTPS", "Trang '{d}' không dùng kết nối bảo mật HTTPS"),
    "MANY_SUBDOMAINS": ("URL_PHISHING_PATTERN", "Địa chỉ '{d}' có mẫu thường gặp ở trang đăng nhập giả"),
    "INVALID_URL": ("URL_INVALID", "Link không hợp lệ"),
}


@dataclass
class FusionResult:
    risk_score: float
    risk_level: str
    category: str
    reasons: list[Reason]
    advice: str


def _url_reasons(urls: list[UrlAnalysis], include_safe: bool = False) -> list[Reason]:
    out = []
    for u in urls:
        if u.risk_level == "safe" and not include_safe:
            continue
        for flag in u.flags:
            key, _, brand = flag.partition(":")
            if key not in URL_REASON:
                continue
            code, tpl = URL_REASON[key]
            msg = tpl.format(d=u.domain, b=brand.capitalize(), age=u.domain_age_days)
            out.append(Reason(code=code, message=msg, weight=round(SCORES.get(key, 0.1) * W_URL, 2)))
    return out


def level_of_score(score: float, rules_only: bool = False) -> str:
    t_suspicious = T_SUSPICIOUS_RULES_ONLY if rules_only else T_SUSPICIOUS
    return "dangerous" if score >= T_DANGEROUS else "suspicious" if score >= t_suspicious else "safe"


def _apply_decisive_rules(score: float, rule_hits: list[RuleHit], rules_only: bool) -> float:
    """Asking for an OTP is dangerous however friendly the wording. Rules alone stay at "suspicious"."""
    if not rules_only and any(h.decisive for h in rule_hits):
        return max(score, T_DANGEROUS)
    return score


def _text_model_reason(p: float, label: str, code_prefix: str, what: str) -> Reason | None:
    if p >= 0.75:
        return Reason(code=f"{code_prefix}_SCAM", weight=round(W_TEXT * p, 2),
                      message=f"{what} giống tin nhắn lừa đảo{' ' + label if label else ''} "
                              f"(độ tin cậy {p:.0%})")
    if p >= 0.45:
        return Reason(code=f"{code_prefix}_SUSPICIOUS", weight=round(W_TEXT * p, 2),
                      message=f"{what} có điểm giống tin lừa đảo ({p:.0%})")
    return None


def _dedupe(reasons: list[Reason]) -> list[Reason]:
    seen, unique = set(), []
    for r in sorted(reasons, key=lambda r: -r.weight):
        if (r.code, r.message) not in seen:
            seen.add((r.code, r.message))
            unique.append(r)
    return unique


@dataclass
class SectionResult:
    risk_score: float
    risk_level: str
    reasons: list[Reason]


def score_text_section(p_text: float | None, rule_hits: list[RuleHit], category: str = "",
                       rules_only: bool = False) -> SectionResult:
    """Report 1: text model on the message + rules on the message text (links are scored in report 3)."""
    w_rules = W_RULES_ONLY if rules_only else W_RULES
    p = p_text or 0.0
    p_rules = min(1.0, sum(h.weight for h in rule_hits))
    score = _apply_decisive_rules(1 - (1 - W_TEXT * p) * (1 - w_rules * p_rules), rule_hits, rules_only)
    score = round(min(1.0, score), 3)
    model_reason = _text_model_reason(p, CATEGORY_LABEL.get(category, ""), "TEXT_MODEL", "Nội dung")
    reasons = [model_reason] if model_reason else []
    reasons += [Reason(code=h.code, message=h.message, weight=h.weight) for h in rule_hits]
    return SectionResult(score, level_of_score(score, rules_only), _dedupe(reasons))


def score_image_section(p_ocr_text: float | None, rule_hits: list[RuleHit], rules_only: bool = False,
                        links: list[UrlAnalysis] | None = None) -> SectionResult:
    """Report 2: one image. Text model on the OCR text, rules on that text, QR/AI-image hits, its links."""
    w_rules = W_RULES_ONLY if rules_only else W_RULES
    p = p_ocr_text or 0.0
    p_rules = min(1.0, sum(h.weight for h in rule_hits))
    p_url = max((u.risk_score for u in links or []), default=0.0)
    score = 1 - (1 - W_IMAGE * p) * (1 - w_rules * p_rules) * (1 - W_URL * p_url)
    if any(u.risk_level == "dangerous" for u in links or []):
        score = max(score, 0.95)
    score = round(min(1.0, _apply_decisive_rules(score, rule_hits, rules_only)), 3)
    reasons = []
    if p >= 0.6:
        reasons.append(Reason(code="IMAGE_OCR_SCAM", weight=round(W_IMAGE * p, 2),
                              message=f"Chữ trong ảnh có nội dung lừa đảo ({p:.0%})"))
    elif p >= 0.45:
        reasons.append(Reason(code="IMAGE_OCR_SUSPICIOUS", weight=round(W_IMAGE * p, 2),
                              message=f"Chữ trong ảnh có điểm giống tin lừa đảo ({p:.0%})"))
    reasons += [Reason(code=h.code, message=h.message, weight=h.weight) for h in rule_hits]
    reasons += _url_reasons(links or [])
    return SectionResult(score, level_of_score(score, rules_only), _dedupe(reasons))


def link_reasons(url: UrlAnalysis) -> list[Reason]:
    """Report 3: reasons for one link."""
    return _dedupe(_url_reasons([url], include_safe=True))  # weak signals too: the card explains its flags


def fuse(text: TextResult | None, images: list[ImageAnalysis], urls: list[UrlAnalysis],
         rule_hits: list[RuleHit], rules_only: bool = False) -> FusionResult:
    w_rules = W_RULES_ONLY if rules_only else W_RULES
    t_suspicious = T_SUSPICIOUS_RULES_ONLY if rules_only else T_SUSPICIOUS
    p_text = text.scam_probability if text else 0.0
    p_image = max((i.scam_probability for i in images), default=0.0)
    p_url = max((u.risk_score for u in urls), default=0.0)
    p_rules = min(1.0, sum(h.weight for h in rule_hits))

    score = (
        1
        - (1 - W_TEXT * p_text)
        * (1 - W_IMAGE * p_image)
        * (1 - W_URL * p_url)
        * (1 - w_rules * p_rules)
    )
    if any(u.risk_level == "dangerous" for u in urls):  # a dangerous link decides alone
        score = max(score, 0.95)
    score = round(min(1.0, _apply_decisive_rules(score, rule_hits, rules_only)), 3)
    level = "dangerous" if score >= T_DANGEROUS else "suspicious" if score >= t_suspicious else "safe"

    # Category
    if level == "safe":
        category = "none"
    elif text and text.category not in ("none", "other_scam") and text.category_confidence >= 0.5:
        category = text.category
    elif cats := sorted((h for h in rule_hits if h.category), key=lambda h: -h.weight):
        category = cats[0].category or "other_scam"
    elif any(u.risk_level != "safe" for u in urls):
        category = "phishing_account"
    else:
        category = "other_scam"

    # Reasons
    reasons: list[Reason] = []
    if p_text >= 0.75:
        label = CATEGORY_LABEL.get(category, "")
        reasons.append(Reason(code="TEXT_MODEL_SCAM", weight=round(W_TEXT * p_text, 2),
                              message=f"Nội dung giống tin nhắn lừa đảo{' ' + label if label else ''} "
                                      f"(độ tin cậy {p_text:.0%})"))
    elif p_text >= 0.45:
        reasons.append(Reason(code="TEXT_MODEL_SUSPICIOUS", weight=round(W_TEXT * p_text, 2),
                              message=f"Nội dung có điểm giống tin lừa đảo ({p_text:.0%})"))
    if p_image >= 0.6:
        reasons.append(Reason(code="IMAGE_OCR_SCAM", weight=round(W_IMAGE * p_image, 2),
                              message="Chữ trong ảnh có nội dung lừa đảo"))
    reasons += _url_reasons(urls)
    reasons += [Reason(code=h.code, message=h.message, weight=h.weight) for h in rule_hits]

    seen, unique = set(), []
    for r in sorted(reasons, key=lambda r: -r.weight):
        if (r.code, r.message) not in seen:
            seen.add((r.code, r.message))
            unique.append(r)

    advice = SAFE_ADVICE if level == "safe" else ADVICE.get(category, ADVICE["other_scam"])
    return FusionResult(score, level, category, unique[:5], advice)
