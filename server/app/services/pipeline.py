"""POST /v1/analyze: three reports (text, each image, links) and one overall verdict.
Spec: document.md 7.1, 8.2.

Links are taken out of the text: the text model always reads the wording with every link replaced by
`urltoken` ("truy cập ngay: https://abc.xyz" -> "truy cập ngay: urltoken"), and each link goes to the link
report, where its domain is checked. A fake link does not stop the text model, OCR or CLIP: it only makes
the overall verdict dangerous. Everything runs together: text model, OCR -> text model, CLIP, link checks."""

import asyncio
import json
import logging
import re
import time
import uuid
from dataclasses import dataclass, field

from fastapi.concurrency import run_in_threadpool
from PIL import Image

from app.schemas import (
    AiImageResult,
    AnalyzeRequest,
    AnalyzeResponse,
    ImageAnalysis,
    ImageReport,
    LinkReport,
    LinkSource,
    TextAnalysis,
    TextReport,
)
from app.services.fusion import fuse, link_reasons, score_image_section, score_text_section
from app.services.images import decode_image
from app.services.link_extract import MAX_LINKS, extract_links, has_words, mask_links, merge_links
from app.services.qr import decode_qr, is_bank_transfer_qr
from app.services.resources import Resources
from app.services.rules import RuleHit, evaluate_rules
from app.services.text_classifier import TextClassifier, TextResult
from app.services.text_windows import WindowedResult, predict_windows

log = logging.getLogger("scamshield.analyze")
RULES_ONLY_VERSION = "rules-only"
MIN_OCR_TEXT = 10
W_AI_IMAGE = 0.1  # weak signal: an AI-made picture is not a scam by itself

SKIP_ONLY_LINKS = "Tin nhắn chỉ có link, không có nội dung để mô hình đánh giá (xem báo cáo link)"
SKIP_NO_MODEL = "Server chưa có mô hình văn bản (đang dùng luật)"
SKIP_NO_OCR = "Server chưa bật đọc chữ trong ảnh (OCR)"
SKIP_NO_TEXT = "Không đọc được đủ chữ trong ảnh"


def _has_unofficial_link(links: list[str], res: Resources) -> bool:
    """A bank name next to the bank's own link is not a sign of impersonation."""
    return any("WHITELISTED" not in u.flags for u in res.url_checker.scan(links))


def _has_unknown_link(links: list[str], res: Resources) -> bool:
    return any(not res.url_checker.is_known_safe(u) for u in links)


def _link_key(url: str) -> str:
    return re.sub(r"^https?://", "", url.lower()).rstrip("/")


def _ai_hit(ai: AiImageResult | None) -> list[RuleHit]:
    if ai is None or not ai.is_ai:
        return []
    message = f"Ảnh có dấu hiệu được tạo bằng AI ({ai.probability:.0%})"
    return [RuleHit("IMAGE_AI_GENERATED", message, W_AI_IMAGE)]


async def _detect_ai(img: Image.Image, res: Resources) -> AiImageResult | None:
    return await run_in_threadpool(res.ai_image.predict, img) if res.ai_image else None


@dataclass
class ImageOutcome:
    report: ImageReport
    legacy: ImageAnalysis
    hits: list[RuleHit] = field(default_factory=list)
    text_hits: list[RuleHit] = field(default_factory=list)  # hits of this image only, for its report
    links: list[str] = field(default_factory=list)


async def _analyze_image(idx: int, img: Image.Image, res: Resources, clf: TextClassifier) -> ImageOutcome:
    qr_payloads = await run_in_threadpool(decode_qr, img)
    qr_urls = [p for p in qr_payloads if p.lower().startswith(("http://", "https://"))]
    ocr_text, ai = await asyncio.gather(res.ocr.read(img), _detect_ai(img, res))  # CLIP runs while OCR reads
    ocr_links = extract_links(ocr_text)  # checked in the link report; the model sees `urltoken` instead
    model_input = mask_links(ocr_text, res.url_checker.is_known_safe) if ocr_text else ""

    prob: float | None = None
    skipped: str | None = None
    if not ocr_text:
        skipped = SKIP_NO_OCR if not getattr(res.ocr, "enabled", True) else SKIP_NO_TEXT
    elif not clf.ready:
        skipped = SKIP_NO_MODEL
    elif not has_words(model_input) or len(model_input) < MIN_OCR_TEXT:
        skipped = SKIP_NO_TEXT
    else:
        prob = (await run_in_threadpool(clf.predict, model_input)).scam_probability

    hits: list[RuleHit] = []
    if ocr_text:
        hits = evaluate_rules(ocr_text, has_links=_has_unofficial_link(ocr_links, res),
                              has_unknown_link=_has_unknown_link(ocr_links, res))
    if qr_urls:
        hits.append(RuleHit("IMAGE_QR_LINK", "Ảnh chứa mã QR dẫn tới một đường link", 0.1))
    if any(is_bank_transfer_qr(p) for p in qr_payloads):
        hits.append(RuleHit("IMAGE_BANK_TRANSFER", "Ảnh chứa mã QR chuyển khoản ngân hàng", 0.15))
    hits += _ai_hit(ai)

    links = list(dict.fromkeys(qr_urls + ocr_links))
    report = ImageReport(index=idx, ocr_text=ocr_text, model_input=model_input,
                         text_scam_probability=None if prob is None else round(prob, 3), ai_generated=ai,
                         qr_payloads=qr_payloads, links=links, skipped_reason=skipped)
    legacy = ImageAnalysis(index=idx, ocr_text=ocr_text, qr_payloads=qr_payloads,
                           scam_probability=round(prob or 0.0, 3))
    return ImageOutcome(report, legacy, hits, hits, links)


async def run_pipeline(req: AnalyzeRequest, res: Resources) -> AnalyzeResponse:
    t0 = time.perf_counter()
    request_id = str(uuid.uuid4())
    text = req.text
    links = merge_links(req.links, text)
    images = [decode_image(i) for i in req.images]
    # The model auto-updater can swap the classifier at any time: one model serves the whole request.
    clf = res.classifier
    model_ready = clf.ready
    model_version = clf.version if model_ready else RULES_ONLY_VERSION
    is_known_safe = res.url_checker.is_known_safe
    text_input = mask_links(text, is_known_safe) if text.strip() else ""

    text_skip = SKIP_ONLY_LINKS if not has_words(text_input) else None if model_ready else SKIP_NO_MODEL

    async def text_task() -> WindowedResult | None:
        if text_skip:
            return None
        return await run_in_threadpool(predict_windows, clf.predict, text_input)

    # Text model, link checks (static + redirects, WHOIS, Safe Browsing) and every image run together.
    windowed, url_results, *outcomes = await asyncio.gather(
        text_task(),
        res.url_checker.check_many(links),
        *(_analyze_image(i, img, res, clf) for i, img in enumerate(images)),
    )
    text_result: TextResult | None = windowed.result if windowed else None

    text_hits = evaluate_rules(
        text, has_links=_has_unofficial_link(links, res), has_unknown_link=_has_unknown_link(links, res),
    ) if text else []
    rule_hits = list(text_hits)
    for o in outcomes:
        rule_hits += o.hits

    # Links found in images that the message does not already have (QR codes, text read by OCR)
    known = {_link_key(u) for u in links}
    image_links = [u for o in outcomes for u in o.links if _link_key(u) not in known]
    extra = list(dict.fromkeys(image_links))[: max(0, MAX_LINKS - len(links))]
    if extra:
        url_results = [*url_results, *await res.url_checker.check_many(extra)]

    image_analyses = [o.legacy for o in outcomes]
    has_fake_link = any(u.risk_level == "dangerous" for u in url_results)
    fused = fuse(text_result, image_analyses, url_results, rule_hits, rules_only=not model_ready)

    # ---------- Report 3: links, with where each one was found ----------
    by_key = {_link_key(u.url): u for u in url_results}
    sources: dict[str, list[LinkSource]] = {}
    for u in links:
        sources.setdefault(_link_key(u), []).append(LinkSource(kind="message"))
    for o in outcomes:
        for u in o.links:
            src = sources.setdefault(_link_key(u), [])
            if not any(s.kind == "image" and s.image_index == o.report.index for s in src):
                src.append(LinkSource(kind="image", image_index=o.report.index))
    link_report = [
        LinkReport(url=a.url, final_url=a.final_url, domain=a.domain, sources=sources[key],
                   risk_level=a.risk_level, risk_score=a.risk_score, flags=a.flags,
                   domain_age_days=a.domain_age_days, reasons=link_reasons(a), verified=is_known_safe(a.url))
        for key, a in by_key.items() if key in sources
    ]

    # ---------- Report 2: each image ----------
    image_reports = []
    for o in outcomes:
        own_links = [by_key[k] for k in (_link_key(u) for u in o.links) if k in by_key]
        section = score_image_section(o.report.text_scam_probability, o.text_hits, not model_ready, own_links)
        image_reports.append(o.report.model_copy(update={
            "risk_level": section.risk_level, "risk_score": section.risk_score, "reasons": section.reasons}))

    # ---------- Report 1: the message text ----------
    text_report = None
    if text.strip():
        p_text = text_result.scam_probability if text_result else None
        category = fused.category if text_result else "none"
        section = score_text_section(p_text, text_hits, category, not model_ready)
        text_report = TextReport(
            model_input=text_input, model_used=text_result is not None, skipped_reason=text_skip,
            flagged_excerpt=windowed.excerpt if windowed else None,
            windows=windowed.windows if windowed else 0,
            scam_probability=None if p_text is None else round(p_text, 3),
            category=text_result.category if text_result else "none",
            risk_level=section.risk_level, risk_score=section.risk_score, reasons=section.reasons,
        )

    ms = int((time.perf_counter() - t0) * 1000)
    ai_version = res.ai_image.version if res.ai_image and res.ai_image.loaded else None
    # Log KHÔNG chứa nội dung tin nhắn / URL đầy đủ
    log.info(json.dumps({
        "request_id": request_id, "platform": req.platform, "has_text": bool(text),
        "n_links": len(link_report), "n_images": len(images), "risk_level": fused.risk_level,
        "has_fake_link": has_fake_link, "risk_score": fused.risk_score,
        "domains": sorted({u.domain for u in url_results}),
        "n_ai_images": sum(1 for r in image_reports if r.ai_generated and r.ai_generated.is_ai),
        "model_version": model_version, "ai_image_model_version": ai_version, "processing_ms": ms,
    }))

    return AnalyzeResponse(
        request_id=request_id,
        risk_level=fused.risk_level,
        risk_score=fused.risk_score,
        category=fused.category,
        reasons=fused.reasons,
        advice=fused.advice,
        text_report=text_report,
        image_reports=image_reports,
        link_report=link_report,
        text_analysis=TextAnalysis(
            scam_probability=round(text_result.scam_probability, 3),
            category=text_result.category,
            category_confidence=round(text_result.category_confidence, 3),
        ) if text_result else None,
        url_analysis=url_results,
        image_analysis=image_analyses,
        model_version=model_version,
        ai_image_model_version=ai_version,
        processing_ms=ms,
    )
