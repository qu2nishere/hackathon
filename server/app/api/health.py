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
        uptime_s=int(time.time() - request.app.state.started_at),
    )
