"""Tải cấu hình + trọng số VietOCR MỘT LẦN vào models/vietocr/ (cần mạng tới vocr.vn).

Sau bước này server nạp model từ file (`Cfg.load_config_from_file`), KHÔNG gọi vocr.vn lúc chạy.
Nên đẩy thư mục models/vietocr/ lên Hugging Face Hub cùng model văn bản để deploy không phụ thuộc vocr.vn.

Cách dùng (chạy trong thư mục server/):
    python scripts/download_vietocr.py                      # vgg_transformer (chính xác hơn)
    python scripts/download_vietocr.py --model vgg_seq2seq  # nhanh hơn trên CPU
"""

import argparse
from pathlib import Path

import requests
import yaml

CONFIG_URL = "https://vocr.vn/data/vietocr/config/"
CONFIG_FILES = {"vgg_transformer": "vgg-transformer.yml", "vgg_seq2seq": "vgg-seq2seq.yml"}


def fetch_yaml(name: str) -> dict:
    r = requests.get(CONFIG_URL + name, timeout=30)
    r.raise_for_status()
    return yaml.safe_load(r.text)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", choices=sorted(CONFIG_FILES), default="vgg_transformer")
    ap.add_argument("--out", default="models/vietocr")
    args = ap.parse_args()

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    cfg = fetch_yaml("base.yml")
    cfg.update(fetch_yaml(CONFIG_FILES[args.model]))  # giống Cfg.load_config_from_name của VietOCR

    weights_url = cfg["weights"]
    with requests.get(weights_url, stream=True, timeout=120) as r:
        r.raise_for_status()
        with (out / "weights.pth").open("wb") as f:
            for chunk in r.iter_content(chunk_size=1 << 20):
                f.write(chunk)

    cfg["weights"] = "weights.pth"  # server ghi đè bằng đường dẫn tuyệt đối khi nạp
    cfg["model_name"] = args.model
    (out / "config.yml").write_text(yaml.safe_dump(cfg, allow_unicode=True), encoding="utf-8")
    size_mb = (out / "weights.pth").stat().st_size / 1e6
    print(f"Đã lưu {out / 'config.yml'} và {out / 'weights.pth'} ({size_mb:.0f} MB) — model {args.model}")


if __name__ == "__main__":
    main()
