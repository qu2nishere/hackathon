import logging

from PIL import Image

log = logging.getLogger("scamshield.qr")


def decode_qr(img: Image.Image) -> list[str]:
    try:
        from pyzbar.pyzbar import ZBarSymbol, decode
    except Exception:  # thiếu libzbar0
        log.warning("pyzbar_unavailable")
        return []
    decoded = decode(img.convert("L"), symbols=[ZBarSymbol.QRCODE])
    out = [s.data.decode("utf-8", errors="replace") for s in decoded]
    return list(dict.fromkeys(out))


def is_bank_transfer_qr(payload: str) -> bool:
    """VietQR/EMVCo bắt đầu bằng '000201'."""
    return payload.startswith("000201")
