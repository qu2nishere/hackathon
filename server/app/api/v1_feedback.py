import json
from datetime import UTC, datetime
from pathlib import Path

from fastapi import APIRouter, Depends, Response

from app.config import get_settings
from app.deps import require_api_key
from app.schemas import FeedbackRequest

router = APIRouter(tags=["feedback"], dependencies=[Depends(require_api_key)])


@router.post("/feedback", status_code=204)
async def feedback(body: FeedbackRequest) -> Response:
    folder = Path(get_settings().feedback_dir)
    folder.mkdir(parents=True, exist_ok=True)
    now = datetime.now(UTC)
    record = {"ts": now.isoformat(), **body.model_dump()}  # text chỉ có khi người dùng cho phép
    with (folder / f"{now:%Y-%m-%d}.jsonl").open("a", encoding="utf-8") as f:
        f.write(json.dumps(record, ensure_ascii=False) + "\n")
    return Response(status_code=204)
