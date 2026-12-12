import asyncio
import json
import logging
import time
import uuid

from fastapi.concurrency import run_in_threadpool
from PIL import Image

from app.schemas import AnalyzeRequest, AnalyzeResponse, ImageAnalysis, TextAnalysis
from app.services.fusion import fuse
from app.services.images import decode_image
from app.services.link_extract import MAX_LINKS, extract_links, merge_links, remove_links
from app.services.qr import decode_qr, is_bank_transfer_qr
from app.services.resources import Resources
from app.services.rules import RuleHit, evaluate_rules
from app.services.text_classifier import TextClassifier

log = logging.getLogger("scamshield.analyze")
RULES_ONLY_VERSION = "rules-only"
MIN_OCR_TEXT = 10


def _has_dangerous_link(links: list[str], res: Resources) -> bool:
    return any(u.risk_level == "dangerous" for u in res.url_checker.scan(links))


def _has_unofficial_link(links: list[str], res: Resources) -> bool:
    """A bank name next to the bank's own link is not a sign of impersonation."""
    return any("WHITELISTED" not in u.flags for u in res.url_checker.scan(links))


def _has_unknown_link(links: list[str], res: Resources) -> bool:
    return any(not res.url_checker.is_known_safe(u) for u in links)


def _model_text(text: str, res: Resources) -> str:
    """Text for the model without well-known links: the link filter already cleared them, and the
    `urltoken` they would become raises the scam score. Unknown links stay, they are a useful signal.
    Empty when the message is nothing but links: there is no wording to judge, the link checks decide."""
    if not any(ch.isalnum() for ch in remove_links(text, lambda _: True)):
        return ""
    return remove_links(text, res.url_checker.is_known_safe)


async def _analyze_image(
    idx: int, img: Image.Image, res: Resources, clf: TextClassifier
) -> tuple[ImageAnalysis, list[RuleHit], list[str]]:
    qr_payloads = await run_in_threadpool(decode_qr, img)
    qr_urls = [p for p in qr_payloads if p.lower().startswith(("http://", "https://"))]
    blocked = _has_dangerous_link(qr_urls, res)
    ocr_text = "" if blocked else await res.ocr.read(img)
    ocr_links = extract_links(ocr_text)
    blocked = blocked or _has_dangerous_link(ocr_links, res)
    prob = 0.0
    hits: list[RuleHit] = []
    model_text = _model_text(ocr_text, res)
    if not blocked and clf.ready and len(model_text) >= MIN_OCR_TEXT:
        prob = (await run_in_threadpool(clf.predict, model_text)).scam_probability
    if ocr_text:
        hits = evaluate_rules(ocr_text, has_links=_has_unofficial_link(ocr_links, res),
                              has_unknown_link=_has_unknown_link(ocr_links, res))
    if qr_urls:
        hits.append(RuleHit("IMAGE_QR_LINK", "Ảnh chứa mã QR dẫn tới một đường link", 0.1))
    if any(is_bank_transfer_qr(p) for p in qr_payloads):
        hits.append(RuleHit("IMAGE_BANK_TRANSFER", "Ảnh chứa mã QR chuyển khoản ngân hàng", 0.15))
    analysis = ImageAnalysis(
        index=idx, ocr_text=ocr_text, qr_payloads=qr_payloads, scam_probability=round(prob, 3)
    )
    return analysis, hits, qr_urls + ocr_links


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

    async def text_task():
        model_text = _model_text(text, res)
        if not model_ready or not model_text:  # nothing left when the message is only links
            return None
        return await run_in_threadpool(clf.predict, model_text)

    # Layer 1: link scan. An obviously fake link settles the message, so the model and OCR are skipped.
    scanned = res.url_checker.scan(links)
    link_blocked = any(u.risk_level == "dangerous" for u in scanned)
    if link_blocked:
        text_result, url_results, image_results = None, scanned, []
    else:
        # Layer 2: the model runs together with the slow link checks (redirects, WHOIS, Safe Browsing)
        text_result, url_results, *image_results = await asyncio.gather(
            text_task(),
            res.url_checker.check_many(links),
            *(_analyze_image(i, img, res, clf) for i, img in enumerate(images)),
        )

    rule_hits = evaluate_rules(
        text, has_links=_has_unofficial_link(links, res), has_unknown_link=_has_unknown_link(links, res),
    ) if text else []
    image_analyses: list[ImageAnalysis] = []
    qr_urls: list[str] = []
    for analysis, hits, urls in image_results:
        image_analyses.append(analysis)
        rule_hits += hits
        qr_urls += urls
    extra = [u for u in dict.fromkeys(qr_urls) if u not in links][: MAX_LINKS - len(links)]
    if extra:
        url_results += await res.url_checker.check_many(extra)

    fused = fuse(text_result, image_analyses, url_results, rule_hits, rules_only=not model_ready)
    ms = int((time.perf_counter() - t0) * 1000)

    # Log KHÔNG chứa nội dung tin nhắn / URL đầy đủ
    log.info(json.dumps({
        "request_id": request_id, "platform": req.platform, "has_text": bool(text),
        "n_links": len(links), "n_images": len(images), "risk_level": fused.risk_level,
        "link_blocked": link_blocked, "risk_score": fused.risk_score,
        "domains": sorted({u.domain for u in url_results}),
        "model_version": model_version, "processing_ms": ms,
    }))

    return AnalyzeResponse(
        request_id=request_id,
        risk_level=fused.risk_level,
        risk_score=fused.risk_score,
        category=fused.category,
        reasons=fused.reasons,
        advice=fused.advice,
        text_analysis=TextAnalysis(
            scam_probability=round(text_result.scam_probability, 3),
            category=text_result.category,
            category_confidence=round(text_result.category_confidence, 3),
        ) if text_result else None,
        url_analysis=url_results,
        image_analysis=image_analyses,
        model_version=model_version,
        processing_ms=ms,
    )
