from typing import Literal

from pydantic import BaseModel, Field

Platform = Literal["zalo", "messenger", "instagram", "discord", "unknown"]
RiskLevel = Literal["safe", "suspicious", "dangerous"]
Category = Literal[
    "none", "impersonation_bank", "impersonation_authority", "impersonation_delivery", "fake_job",
    "investment", "prize_scam", "loan_scam", "borrow_money", "phishing_account", "romance",
    "shopping", "other_scam",
]


class ImageIn(BaseModel):
    data: str = Field(max_length=2_800_000)  # base64 của ảnh ~2 MB
    mime: Literal["image/jpeg", "image/png", "image/webp"] = "image/jpeg"


class ClientInfo(BaseModel):
    version: str = "0.0.0"


class AnalyzeRequest(BaseModel):
    platform: Platform = "unknown"
    text: str = Field(default="", max_length=5000)
    links: list[str] = Field(default_factory=list, max_length=5)
    images: list[ImageIn] = Field(default_factory=list, max_length=3)
    lang: str = "vi"
    client: ClientInfo = Field(default_factory=ClientInfo)


class Reason(BaseModel):
    code: str
    message: str
    weight: float


class TextAnalysis(BaseModel):
    scam_probability: float
    category: Category
    category_confidence: float


class UrlAnalysis(BaseModel):
    url: str
    final_url: str
    domain: str
    risk_level: RiskLevel
    risk_score: float
    flags: list[str]
    domain_age_days: int | None = None


class ImageAnalysis(BaseModel):
    index: int
    ocr_text: str = ""
    qr_payloads: list[str] = Field(default_factory=list)
    scam_probability: float = 0.0


class TextReport(BaseModel):
    """Report 1: the text model (viSoBERT) on the message text."""

    model_input: str = ""  # text given to the model: unknown links -> "urltoken", well-known links cut
    model_used: bool = False
    skipped_reason: str | None = None  # why the model did not run
    # Long chats are scored a few messages at a time (text_windows.py); the piece that scored highest
    flagged_excerpt: str | None = None
    windows: int = 0  # pieces scored by the model; 1 = the whole text at once
    scam_probability: float | None = None
    category: Category = "none"
    risk_level: RiskLevel = "safe"
    risk_score: float = 0.0
    reasons: list[Reason] = Field(default_factory=list)


class AiImageResult(BaseModel):
    probability: float  # CLIP + linear probe: estimated probability that the image is AI-generated
    is_ai: bool  # probability >= threshold
    threshold: float
    model_version: str


class ImageReport(BaseModel):
    """Report 2: one image. Text read from the image (OCR) -> text model, and CLIP AI-image detector."""

    index: int  # position in AnalyzeRequest.images
    ocr_text: str = ""
    model_input: str = ""
    text_scam_probability: float | None = None
    ai_generated: AiImageResult | None = None  # None when the detector is not available
    qr_payloads: list[str] = Field(default_factory=list)
    links: list[str] = Field(default_factory=list)  # links found in the image (QR + OCR)
    skipped_reason: str | None = None
    risk_level: RiskLevel = "safe"
    risk_score: float = 0.0
    reasons: list[Reason] = Field(default_factory=list)


class LinkSource(BaseModel):
    kind: Literal["message", "image"]
    image_index: int | None = None


class LinkReport(BaseModel):
    """Report 3: one link, found in the message text/href or in an image (QR, OCR)."""

    url: str
    final_url: str
    domain: str
    sources: list[LinkSource]
    risk_level: RiskLevel
    risk_score: float
    flags: list[str]
    domain_age_days: int | None = None
    reasons: list[Reason] = Field(default_factory=list)
    verified: bool = False  # in the trusted domain list with nothing suspicious; False = unknown site


class AnalyzeResponse(BaseModel):
    request_id: str
    # Overall verdict (all signals together)
    risk_level: RiskLevel
    risk_score: float
    category: Category
    reasons: list[Reason]
    advice: str
    # The three reports (document.md 7.1)
    text_report: TextReport | None = None  # None when the request has no text
    image_reports: list[ImageReport] = Field(default_factory=list)
    link_report: list[LinkReport] = Field(default_factory=list)
    # Older raw fields, kept for compatibility
    text_analysis: TextAnalysis | None
    url_analysis: list[UrlAnalysis]
    image_analysis: list[ImageAnalysis]
    model_version: str
    ai_image_model_version: str | None = None
    processing_ms: int


class UrlBatchRequest(BaseModel):
    urls: list[str] = Field(min_length=1, max_length=10)


class UrlBatchResponse(BaseModel):
    results: list[UrlAnalysis]


class FeedbackRequest(BaseModel):
    request_id: str | None = None
    user_label: Literal["scam", "not_scam"]
    predicted_level: RiskLevel | None = None
    content_hash: str = Field(default="", max_length=128)
    text: str | None = Field(default=None, max_length=5000)
    platform: Platform = "unknown"


class HealthResponse(BaseModel):
    status: str
    model_loaded: bool
    model_version: str
    ocr_loaded: bool
    ai_image_loaded: bool = False
    ai_image_model_version: str | None = None
    uptime_s: int
