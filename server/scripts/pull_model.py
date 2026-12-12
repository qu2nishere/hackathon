"""Download the text model from Hugging Face Hub into MODEL_DIR, then check that the server can load it.

Run from server/ with the virtualenv active:
    python scripts/pull_model.py                    # repo + tag from .env (HF_MODEL_REPO, HF_MODEL_REVISION)
    python scripts/pull_model.py --revision v3      # another tag
    python scripts/pull_model.py --fp32             # also fetch model_fp32.onnx (~390 MB)
    python scripts/pull_model.py --no-check         # download only (used by the Dockerfile)

Re-running only fetches files that changed. Spec: document/model-sync.md."""

import argparse
import logging
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import get_settings  # noqa: E402
from app.services.text_classifier import (  # noqa: E402
    TextClassifier,
    check_manifest,
    download_model,
    read_manifest,
)

DEFAULT_REPO = "morex3/scamshield-vi-model"
SAMPLE = "Tài khoản của bạn sắp bị khoá, gửi mã OTP cho mình để xác minh ngay"


def _list_tags(repo: str, token: str) -> str:
    try:
        from huggingface_hub import HfApi

        tags = [t.name for t in HfApi(token=token or None).list_repo_refs(repo).tags]
        return ", ".join(sorted(tags)) or "(chưa có tag nào, chỉ có nhánh main)"
    except Exception as e:  # listing is only a hint
        return f"(không lấy được: {type(e).__name__})"


def main() -> int:
    s = get_settings()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--repo", default=s.hf_model_repo or DEFAULT_REPO)
    ap.add_argument("--revision", default=s.hf_model_revision, help="tag / branch / commit (empty = main)")
    ap.add_argument("--model-dir", default=s.model_dir)
    ap.add_argument("--fp32", action="store_true", default=s.onnx_precision == "fp32")
    ap.add_argument("--no-check", action="store_true", help="skip loading the model after download")
    args = ap.parse_args()
    logging.basicConfig(level="INFO", format="%(levelname)s %(name)s %(message)s")

    model_dir = Path(args.model_dir)
    print(f"Tải {args.repo} @ {args.revision or 'main'} → {model_dir.resolve()}")
    try:
        download_model(args.repo, model_dir, args.revision, s.hf_token, include_fp32=args.fp32)
    except Exception as e:
        if type(e).__name__ == "RevisionNotFoundError":
            print(f"LỖI: repo {args.repo} không có tag/nhánh '{args.revision}'.", file=sys.stderr)
            print(f"Tag đang có: {_list_tags(args.repo, s.hf_token)}", file=sys.stderr)
            print("Sửa HF_MODEL_REVISION trong .env (để trống = nhánh main) rồi chạy lại.", file=sys.stderr)
            return 1
        print(f"LỖI tải model: {type(e).__name__}: {e}", file=sys.stderr)
        print("Kiểm tra mạng, tên repo/tag, và HF_TOKEN nếu repo private.", file=sys.stderr)
        return 1

    files = sorted(p for p in model_dir.iterdir() if p.is_file() and not p.name.startswith("."))
    if not any(p.suffix in (".onnx", ".joblib") for p in files):
        # huggingface_hub may swallow a network error (e.g. 429 rate limit) and return the empty folder
        print("LỖI: không có file model nào trong thư mục sau khi tải.", file=sys.stderr)
        print("Thường do Hugging Face giới hạn lượt gọi (429 Too Many Requests) hoặc mất mạng.",
              file=sys.stderr)
        print("Cách xử lý: điền token Read vào HF_TOKEN trong .env (huggingface.co/settings/tokens) "
              "hoặc đợi vài phút, rồi chạy lại.", file=sys.stderr)
        return 1
    for p in files:
        print(f"  {p.name:28s} {p.stat().st_size / 1e6:8.1f} MB")
    manifest = read_manifest(model_dir)
    print("Manifest:", {k: manifest[k] for k in ("model_version", "preprocess_version", "sklearn_version")
                         if k in manifest})
    if args.no_check:
        return 0

    s = s.model_copy(update={"model_dir": str(model_dir), "hf_download_on_start": False,
                             "onnx_precision": "fp32" if args.fp32 else s.onnx_precision})
    problems = check_manifest(manifest, "onnx") + (
        check_manifest(manifest, "baseline") if Path(s.baseline_path).exists() else [])
    clf = TextClassifier.load(s)
    if not clf.ready:
        print("LỖI: server không nạp được model nào từ các file trên.", file=sys.stderr)
        return 1
    prob = clf.predict(SAMPLE).scam_probability
    print(f"OK: server sẽ nạp '{clf.version}'. Tin thử lừa đảo → scam_probability={prob:.2f}")
    if problems:
        print("CẢNH BÁO:", *sorted(set(problems)), sep="\n  - ")
    return 0


if __name__ == "__main__":
    sys.exit(main())
