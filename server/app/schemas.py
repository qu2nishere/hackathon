from typing import Literal

from pydantic import BaseModel, Field

Platform = Literal["zalo", "messenger", "telegram", "discord", "unknown"]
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
    mode: Literal["prefilter", "all"] = "prefilter"
    prefilter_score: float | None = None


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


class AnalyzeResponse(BaseModel):
    request_id: str
    risk_level: RiskLevel
    risk_score: float
    category: Category
    reasons: list[Reason]
    advice: str
    text_analysis: TextAnalysis | None
    url_analysis: list[UrlAnalysis]
    image_analysis: list[ImageAnalysis]
    model_version: str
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
    uptime_s: int
