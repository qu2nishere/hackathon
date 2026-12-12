"""Publish one model version to Hugging Face Hub: manifest.json + files in ONE commit, then a tag.

The server downloads by tag (HF_MODEL_REVISION=v3), so pushing to main never changes a running server.
Spec: document/model-sync.md.

    # check what would be uploaded (no network)
    python training/scripts/publish_model.py --onnx-dir training/outputs/visobert_v3_onnx \
        --baseline training/outputs/baseline.joblib --model-version visobert-scam-v3 \
        --metrics training/outputs/final_test_metrics.json --tag v3 --dry-run

    # upload (needs a Write token: `hf auth login` or HF_TOKEN=...)
    python training/scripts/publish_model.py ... --tag v3
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from datetime import UTC, datetime
from pathlib import Path

import _paths  # noqa: F401, I001 - adds <repo>/server to sys.path, must come first
from app.services.preprocess import PREPROCESS_VERSION  # noqa: I001

DEFAULT_REPO = "morex3/scamshield-vi-model"
# Files the server reads; anything else in --onnx-dir (checkpoints, temp files) is not uploaded.
ONNX_FILES = (
    "model.onnx", "model.int8.onnx", "model_fp32.onnx", "config.json", "labels.json",
    "preprocess_config.json",
    "tokenizer.json", "tokenizer_config.json", "special_tokens_map.json", "sentencepiece.bpe.model",
    "vocab.txt", "onnx_verify.json",
)
# Remote files of an older text-model version that must not survive next to the new one. Only files at the
# repo root: sub-folders hold other models (ai_image/ = CLIP AI-image detector) and are never touched.
STALE_PATTERNS = (".onnx", ".joblib", ".json", ".txt", ".model")


def stale_files(remote: list[str], uploaded: set[str]) -> list[str]:
    return [f for f in remote if "/" not in f and f.endswith(STALE_PATTERNS)
            and f not in uploaded and f != "manifest.json"]


def _version(module: str) -> str | None:
    try:
        return __import__(module).__version__
    except ImportError:
        return None


def _git_commit() -> str | None:
    try:
        out = subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True,  # noqa: S607
                             check=True, cwd=_paths.ROOT)
        return out.stdout.strip() or None
    except (OSError, subprocess.CalledProcessError):
        return None


def build_manifest(args: argparse.Namespace, files: dict[str, Path]) -> dict:
    onnx_dir = Path(args.onnx_dir) if args.onnx_dir else None
    onnx_verify = {}
    if onnx_dir and (onnx_dir / "onnx_verify.json").exists():
        onnx_verify = json.loads((onnx_dir / "onnx_verify.json").read_text(encoding="utf-8"))
    manifest = {
        "schema": 1,
        "model_version": args.model_version,
        "baseline_version": args.baseline_version if args.baseline else None,
        "tag": args.tag,
        "preprocess_version": PREPROCESS_VERSION,
        "segment": False,
        "onnx_files": {"int8": "model.onnx", "fp32": "model_fp32.onnx"},
        "sklearn_version": _version("sklearn") if args.baseline else None,
        "onnxruntime_version": _version("onnxruntime"),
        "transformers_version": _version("transformers"),
        "int8_parity_passed": onnx_verify.get("parity_passed"),
        "git_commit": _git_commit(),
        "created_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "files": sorted(files),
        "metrics": json.loads(Path(args.metrics).read_text(encoding="utf-8")) if args.metrics else None,
    }
    return {k: v for k, v in manifest.items() if v is not None}


def collect_files(args: argparse.Namespace) -> dict[str, Path]:
    files: dict[str, Path] = {}
    if args.onnx_dir:
        d = Path(args.onnx_dir)
        files |= {name: d / name for name in ONNX_FILES if (d / name).exists()}
        if not any(n.endswith(".onnx") for n in files):
            sys.exit(f"Không thấy file .onnx trong {d}")
        if args.no_fp32:
            files.pop("model_fp32.onnx", None)
    if args.baseline:
        files["baseline.joblib"] = Path(args.baseline)
    if args.metrics:
        files[Path(args.metrics).name] = Path(args.metrics)
    if not files:
        sys.exit("Cần --onnx-dir và/hoặc --baseline")
    return files


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--repo", default=DEFAULT_REPO)
    ap.add_argument("--onnx-dir", help="output folder of export_onnx.py")
    ap.add_argument("--baseline", help="path to baseline.joblib")
    ap.add_argument("--model-version", required=True, help="e.g. visobert-scam-v3 (no -int8/-fp32 suffix)")
    ap.add_argument("--baseline-version", default="tfidf-baseline-v1")
    ap.add_argument("--metrics", help="metrics JSON of THIS model version (copied into manifest.json)")
    ap.add_argument("--tag", required=True, help="e.g. v3; the server pins this tag")
    ap.add_argument("--no-fp32", action="store_true", help="do not upload model_fp32.onnx")
    ap.add_argument("--force-tag", action="store_true", help="move an existing tag to this commit")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    files = collect_files(args)
    manifest = build_manifest(args, files)
    print(json.dumps({k: v for k, v in manifest.items() if k != "metrics"}, indent=2, ensure_ascii=False))
    for name, path in sorted(files.items()):
        print(f"  {name:28s} {path.stat().st_size / 1e6:8.1f} MB")
    if args.dry_run:
        print("--dry-run: không upload.")
        return 0

    from huggingface_hub import CommitOperationAdd, CommitOperationDelete, HfApi

    api = HfApi()
    remote = api.list_repo_files(args.repo)
    manifest_bytes = json.dumps(manifest, indent=2, ensure_ascii=False).encode()
    ops: list = [CommitOperationAdd("manifest.json", manifest_bytes)]
    ops += [CommitOperationAdd(name, str(path)) for name, path in files.items()]
    ops += [CommitOperationDelete(f) for f in stale_files(remote, set(files))]
    commit = api.create_commit(args.repo, operations=ops,
                               commit_message=f"{args.model_version} ({args.tag})")
    if args.force_tag:
        try:
            api.delete_tag(args.repo, tag=args.tag)
        except Exception:  # noqa: S110 - tag did not exist yet
            pass
    api.create_tag(args.repo, tag=args.tag, revision=commit.oid,
                   tag_message=f"{args.model_version}, preprocess v{PREPROCESS_VERSION}")
    print(f"Đã đẩy {args.repo} @ {args.tag} ({commit.oid[:8]}).")
    print(f"Báo người làm server đặt HF_MODEL_REVISION={args.tag} rồi chạy scripts/pull_model.py.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
