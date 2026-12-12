"""Gửi nhanh toàn bộ mẫu trong demo/sample_messages.json vào ScamShield API."""
import json
import os
from pathlib import Path

import httpx

BASE_URL = os.getenv("SCAMSHIELD_API_URL", "http://localhost:8000").rstrip("/")
API_KEY = os.getenv("SCAMSHIELD_API_KEY", "")
SAMPLES = Path(__file__).resolve().parent / "sample_messages.json"


def main() -> None:
    headers = {"X-Api-Key": API_KEY} if API_KEY else {}
    for m in json.loads(SAMPLES.read_text(encoding="utf-8")):
        r = httpx.post(
            f"{BASE_URL}/v1/analyze",
            json={"platform": m["platform"], "text": m["text"], "links": m["links"]},
            headers=headers,
            timeout=10.0,
        ).json()
        ok = "✅" if r.get("risk_level") == m["expected"] else "❌"
        print(ok, m["id"], m["expected"], "→", r.get("risk_level"), r.get("risk_score"), r.get("category"))


if __name__ == "__main__":
    main()
