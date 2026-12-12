import time
from typing import Annotated

from fastapi import APIRouter, Depends, Request

from app.deps import get_resources
from app.schemas import HealthResponse
from app.services.resources import Resources

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
async def health(
    request: Request, res: Annotated[Resources, Depends(get_resources)]
) -> HealthResponse:
    return HealthResponse(
        status="ok",
        model_loaded=res.classifier.ready,
        model_version=res.classifier.version,
        ocr_loaded=res.ocr.loaded,
        ai_image_loaded=bool(res.ai_image and res.ai_image.loaded),
        ai_image_model_version=res.ai_image.version if res.ai_image else None,
        uptime_s=int(time.time() - request.app.state.started_at),
    )
