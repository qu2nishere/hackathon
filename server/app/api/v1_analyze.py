from typing import Annotated

from fastapi import APIRouter, Depends

from app.deps import get_resources, require_api_key
from app.errors import AppError
from app.schemas import AnalyzeRequest, AnalyzeResponse, UrlBatchRequest, UrlBatchResponse
from app.services.pipeline import run_pipeline
from app.services.resources import Resources

router = APIRouter(tags=["analyze"], dependencies=[Depends(require_api_key)])


@router.post("/analyze", response_model=AnalyzeResponse)
async def analyze(
    req: AnalyzeRequest, res: Annotated[Resources, Depends(get_resources)]
) -> AnalyzeResponse:
    if not req.text.strip() and not req.links and not req.images:
        raise AppError(400, "EMPTY_INPUT", "Cần ít nhất một trong text, links hoặc images.")
    # Chưa có model văn bản → vẫn phân tích bằng luật + kiểm tra link + OCR/QR (chế độ rules-only),
    # không trả 503, để extension luôn nhận được kết quả có ích.
    return await run_pipeline(req, res)


@router.post("/analyze/url", response_model=UrlBatchResponse)
async def analyze_url(
    body: UrlBatchRequest, res: Annotated[Resources, Depends(get_resources)]
) -> UrlBatchResponse:
    return UrlBatchResponse(results=await res.url_checker.check_many(body.urls))
