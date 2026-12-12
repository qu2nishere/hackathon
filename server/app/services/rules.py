import re
from dataclasses import dataclass

from app.services.preprocess import normalize_text, remove_diacritics


@dataclass(frozen=True)
class RuleHit:
    code: str
    message: str
    weight: float
    category: str | None = None
    decisive: bool = False  # enough for "dangerous" on its own when a text model is loaded


MONEY = re.compile(r"\d+(?:[.,]\d+)*\s?(?:k|tr|trieu|cu|d|dong|vnd|usd)\b")


def _has(t: str, words: tuple[str, ...]) -> bool:
    return any(re.search(rf"(?<!\w){re.escape(w)}(?!\w)", t) for w in words)


OTP = ("otp", "ma xac nhan", "ma xac thuc", "ma pin", "mat khau")
GIVE = ("gui", "cung cap", "doc", "nhap", "chup", "cho minh", "cho em", "bao lai")
# "đọc giúp mình mã OTP", "gửi mã xác nhận cho anh": the writer wants the reader's code
_CODE = r"(?:otp|ma (?:xac nhan|xac thuc|pin))"
_ME = r"(?:minh|em|anh|chi|co|chu|toi|tao|tui|to|shop|ben (?:em|minh|anh|chi))"
_ASK = r"(?:doc|gui|chup|bao|cho|nhan lai|cung cap)"
OTP_ASK = re.compile(
    rf"(?<!\w){_ASK} (?:lai |giup |ho |dum |qua |cho ){{0,3}}{_ME} (?:\w+ ){{0,4}}?{_CODE}(?!\w)"
    rf"|(?<!\w){_ASK} (?:\w+ ){{0,4}}?{_CODE} (?:\w+ ){{0,6}}?(?:cho|giup|ho|dum|qua) {_ME}(?!\w)"
)
# Safety notices ("không đọc mã OTP cho...") and people sending their own code ("để em gửi mã cho anh")
OTP_NOT_ASK = re.compile(
    rf"(?<!\w)(?:khong|dung|chua|cam|tranh|chang|ko|k|hk|(?:de|da|vua|se) (?:{_ME} )?)(?!\w)"
)
FEE = ("phi", "coc", "dat coc", "nap", "nop", "dong tien")
RECEIVE = ("nhan", "rut", "kich hoat", "qua", "giai thuong", "giai ngan", "ho so", "mo khoa")
TRANSFER = ("chuyen khoan", "ck", "chuyen tien", "so tai khoan", "stk")
URGENT = ("gap", "ngay lap tuc", "trong 24h", "trong 24 gio", "khoa tai khoan", "bi phat", "lenh bat",
          "trieu tap", "het han", "lan cuoi")
AUTHORITY = ("cong an", "vien kiem sat", "toa an", "cuc thue", "bao hiem xa hoi", "dien luc", "canh sat")
AUTHORITY_CTX = ("hop tac", "khong duoc tiet lo", "dieu tra", "vu an", "rua tien", "ma tuy", "lam viec")
BANKS = ("ngan hang", "vietcombank", "bidv", "agribank", "techcombank", "vietinbank", "mbbank", "vpbank",
         "tpbank", "acb", "sacombank", "momo", "zalopay")
BANK_CTX = ("xac minh", "cap nhat", "khoa tai khoan", "dang nhap", "bi khoa", "het han")
DELIVERY = ("giao hang", "shipper", "don hang", "buu dien", "ghtk", "ghn", "viettel post")
DELIVERY_CTX = ("phi", "xac nhan dia chi", "thanh toan", "link")
JOB = ("ctv", "cong tac vien", "viec nhe luong cao", "lam nhiem vu", "tuyen dung online", "lam tai nha",
       "hoa hong")
PRIZE = ("trung thuong", "qua tang", "tri an", "giai thuong", "nhan qua", "may man")
LOGIN = ("dang nhap", "login")
LOGIN_BAIT = ("binh chon", "bau chon", "vote", "nhan qua", "nhan thuong", "qua tang", "trung thuong")
INVEST = (
    "dau tu", "san giao dich", "coin", "forex", "tien ao",
    "lai suat cao", "cam ket loi nhuan", "x2", "x3",
)
PROFIT = ("loi nhuan", "lai", "lai suat", "hoa hong", "phan tram")
BORROW = ("cho minh muon", "cho em muon", "cho chi muon", "cho anh muon", "vay tam", "chuyen giup",
          "ck giup", "ck ho", "muon tam")
PAYBACK = ("toi tra", "mai tra", "gui lai", "tra lien", "gap")


def _asks_for_otp(t: str) -> bool:
    for clause in re.split(r"[.!?;,:\n]+", t):
        clause = re.sub(r"\s+", " ", clause)
        m = OTP_ASK.search(clause)
        if m and not OTP_NOT_ASK.search(clause[:m.start()] + " "):
            return True
    return False


def evaluate_rules(text: str, has_links: bool = False, has_unknown_link: bool = False) -> list[RuleHit]:
    """has_links: a link outside the official sites. has_unknown_link: a link outside all well-known sites."""
    t = remove_diacritics(normalize_text(text).lower())
    money = bool(MONEY.search(t))
    hits: list[RuleHit] = []

    asks_for_otp = _asks_for_otp(t)
    if asks_for_otp or (_has(t, OTP) and _has(t, GIVE)):
        hits.append(RuleHit("RULE_OTP_REQUEST", "Yêu cầu cung cấp mã OTP hoặc mật khẩu", 0.35,
                            "phishing_account", decisive=asks_for_otp))
    # The wording is friendly, so the model scores it low: heavy enough to warn on its own
    if has_unknown_link and _has(t, LOGIN) and _has(t, LOGIN_BAIT):
        hits.append(RuleHit("RULE_LOGIN_BAIT", "Rủ đăng nhập qua link lạ để bình chọn hoặc nhận quà", 0.85,
                            "phishing_account"))
    if _has(t, FEE) and _has(t, RECEIVE):
        hits.append(RuleHit("RULE_FEE_REQUEST", "Yêu cầu trả phí/đặt cọc để nhận quà hoặc tiền", 0.25))
    if _has(t, TRANSFER) and money:
        hits.append(RuleHit("RULE_MONEY_REQUEST", "Yêu cầu chuyển tiền", 0.15))
    if _has(t, URGENT):
        hits.append(RuleHit("RULE_URGENCY", "Tạo áp lực thời gian hoặc đe doạ", 0.1))
    if _has(t, AUTHORITY) and (money or _has(t, AUTHORITY_CTX)):
        hits.append(RuleHit("RULE_IMPERSONATION", "Có dấu hiệu giả danh cơ quan chức năng", 0.3,
                            "impersonation_authority"))
    if _has(t, BANKS) and (has_links or money or _has(t, OTP) or _has(t, BANK_CTX)):
        hits.append(RuleHit("RULE_IMPERSONATION", "Có dấu hiệu giả danh ngân hàng / ví điện tử", 0.25,
                            "impersonation_bank"))
    if _has(t, DELIVERY) and (has_links or _has(t, DELIVERY_CTX)):
        hits.append(RuleHit("RULE_IMPERSONATION", "Có dấu hiệu giả danh đơn vị giao hàng", 0.2,
                            "impersonation_delivery"))
    if _has(t, JOB) and (_has(t, FEE) or _has(t, PROFIT) or "%" in t):
        hits.append(RuleHit("RULE_JOB_OFFER", "Mời làm việc/nhiệm vụ online kèm nạp tiền hoặc hoa hồng", 0.25,
                            "fake_job"))
    if _has(t, PRIZE):
        hits.append(RuleHit("RULE_PRIZE", "Thông báo trúng thưởng / tặng quà", 0.15, "prize_scam"))
    if _has(t, INVEST) and (_has(t, PROFIT) or "%" in t):
        hits.append(RuleHit("RULE_INVESTMENT", "Mời đầu tư hứa hẹn lợi nhuận", 0.2, "investment"))
    if _has(t, BORROW) and (money or _has(t, PAYBACK)):
        hits.append(
            RuleHit("RULE_BORROW", "Hỏi mượn tiền gấp (cần xác minh người quen)", 0.2, "borrow_money")
        )
    return hits
