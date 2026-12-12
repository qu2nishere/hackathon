import asyncio
import contextlib
import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import Limiter
from slowapi.middleware import SlowAPIMiddleware
from slowapi.util import get_remote_address

from app.api import health, v1_analyze, v1_feedback
from app.config import get_settings
from app.errors import error_body, register_error_handlers
from app.services.model_updater import ModelUpdater
from app.services.resources import Resources

settings = get_settings()
logging.basicConfig(level=settings.log_level, format="%(asctime)s %(levelname)s %(name)s %(message)s")


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.started_at = time.time()
    app.state.resources = res = Resources.load(settings)
    updater = None
    if res.settings.hf_model_repo and res.settings.hf_auto_update_minutes > 0:
        updater = asyncio.create_task(ModelUpdater(res).run())
    yield
    if updater:
        updater.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await updater
    await res.aclose()


# HTTP client logs can contain full URLs and API keys.
for logger in ("httpx", "httpcore"):
    logging.getLogger(logger).setLevel(logging.WARNING)

app = FastAPI(title="ScamShield API", version="0.1.0", lifespan=lifespan)

app.state.limiter = Limiter(key_func=get_remote_address, default_limits=[settings.rate_limit])
app.add_middleware(SlowAPIMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=r"(http://localhost(:\d+)?|chrome-extension://.*)" if settings.is_dev else None,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-Api-Key", "X-Client-Version"],
)


@app.middleware("http")
async def limit_body_size(request: Request, call_next):
    length = request.headers.get("content-length")
    if length and length.isdigit() and int(length) > settings.max_body_bytes:
        return JSONResponse(
            status_code=413,
            content=error_body("PAYLOAD_TOO_LARGE", "Dữ liệu gửi lên quá lớn."),
        )
    return await call_next(request)


register_error_handlers(app)
app.include_router(health.router)
app.include_router(v1_analyze.router, prefix="/v1")
app.include_router(v1_feedback.router, prefix="/v1")
