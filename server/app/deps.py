from fastapi import Header, Request

from app.config import get_settings
from app.errors import AppError
from app.services.resources import Resources


def get_resources(request: Request) -> Resources:
    return request.app.state.resources


async def require_api_key(x_api_key: str | None = Header(default=None)) -> None:
    keys = get_settings().api_keys
    if keys and x_api_key not in keys:
        raise AppError(401, "INVALID_API_KEY", "Thiếu hoặc sai API key.")
