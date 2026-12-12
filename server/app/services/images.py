import base64
import binascii
import io

from PIL import Image, ImageOps

from app.errors import AppError
from app.schemas import ImageIn

Image.MAX_IMAGE_PIXELS = 25_000_000  # chống "decompression bomb"
MAX_IMAGE_BYTES = 2 * 1024 * 1024
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}


def decode_image(item: ImageIn) -> Image.Image:
    try:
        raw = base64.b64decode(item.data, validate=True)
    except (binascii.Error, ValueError) as e:
        raise AppError(400, "INVALID_IMAGE", "Ảnh không phải base64 hợp lệ.") from e
    if len(raw) > MAX_IMAGE_BYTES:
        raise AppError(413, "PAYLOAD_TOO_LARGE", "Ảnh vượt quá 2 MB.")
    try:
        img = Image.open(io.BytesIO(raw))
        img.load()
    except Exception as e:
        raise AppError(400, "INVALID_IMAGE", "Không đọc được ảnh.") from e
    if img.format not in ALLOWED_FORMATS:
        raise AppError(400, "INVALID_IMAGE", "Chỉ hỗ trợ JPEG, PNG, WebP.")
    return ImageOps.exif_transpose(img).convert("RGB")  # upright, as browsers show it
