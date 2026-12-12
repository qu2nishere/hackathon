"""Show what the model team has pushed to Hugging Face and compare it with the model in MODEL_DIR.

Run from server/ with the virtualenv active:
    python scripts/model_status.py              # repo + tag from .env
    python scripts/model_status.py -n 10        # show 10 recent commits

Prints: tags, recent commits on main, the version the server is set to use (HF_MODEL_REVISION) and whether
the files on this machine are that version. Read-only: downloads only small metadata files."""

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import get_settings  # noqa: E402
from app.services.text_classifier import local_commit, read_manifest  # noqa: E402

DEFAULT_REPO = "morex3/scamshield-vi-model"
VERSION_FILES = ("manifest.json", "model_version.txt", "preprocess_version.txt")


def remote_version(api, repo: str, revision: str) -> dict:
    from huggingface_hub import hf_hub_download

    info: dict = {}
    for fname in VERSION_FILES:
        try:
            path = hf_hub_download(repo, fname, revision=revision, token=api.token)
            text = Path(path).read_text(encoding="utf-8")
        except Exception:  # noqa: S112 - file not in this version
            continue
        if fname == "manifest.json":
            m = json.loads(text)
            info |= {k: m[k] for k in ("model_version", "preprocess_version", "sklearn_version", "tag",
                                      "int8_parity_passed", "created_at") if k in m}
        else:
            info.setdefault(fname.removesuffix(".txt"), text.strip())
    return info


def main() -> int:
    s = get_settings()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--repo", default=s.hf_model_repo or DEFAULT_REPO)
    ap.add_argument("--revision", default=s.hf_model_revision, help="tag the server uses (empty = main)")
    ap.add_argument("--model-dir", default=s.model_dir)
    ap.add_argument("-n", type=int, default=5, help="number of recent commits to show")
    args = ap.parse_args()

    from huggingface_hub import HfApi

    api = HfApi(token=s.hf_token or None)
    rev = args.revision or "main"
    try:
        refs = api.list_repo_refs(args.repo)
        commits = api.list_repo_commits(args.repo, revision="main")[: args.n]
    except Exception as e:
        print(f"LỖI: không đọc được repo {args.repo}: {type(e).__name__}: {e}", file=sys.stderr)
        print("Kiểm tra mạng / HF_TOKEN (lỗi 429: thêm token hoặc đợi vài phút).", file=sys.stderr)
        return 1

    tag_commit = {t.name: t.target_commit for t in refs.tags}
    print(f"Repo: https://huggingface.co/{args.repo}")
    print("Tag:", ", ".join(f"{n} ({c[:7]})" for n, c in sorted(tag_commit.items())) or "(chưa có tag nào)")

    print(f"\n{len(commits)} commit gần nhất trên main:")
    for c in commits:
        tags = [n for n, cid in tag_commit.items() if cid == c.commit_id]
        when = c.created_at.astimezone().strftime("%d/%m %H:%M")
        who = ", ".join(c.authors) if c.authors else "?"
        tag_note = f"  [{', '.join(tags)}]" if tags else ""
        print(f"  {c.commit_id[:7]}  {when}  {who:12s} {c.title}{tag_note}")

    if rev == "main":
        target = commits[0].commit_id if commits else None
    elif rev in tag_commit:
        target = tag_commit[rev]
    else:
        print(f"\nLỖI: HF_MODEL_REVISION='{rev}' không có trên repo. Sửa trong .env.", file=sys.stderr)
        return 1

    print(f"\nServer được cấu hình dùng: {rev} → commit {target[:7] if target else '?'}")
    for k, v in remote_version(api, args.repo, rev).items():
        print(f"  {k}: {v}")
    if "manifest.json" not in {f for f in api.list_repo_files(args.repo, revision=rev)}:
        print("  (bản này chưa có manifest.json — chưa đẩy bằng publish_model.py)")

    model_dir = Path(args.model_dir)
    mine = local_commit(model_dir)
    local = read_manifest(model_dir)
    print(f"\nMáy này ({model_dir.resolve()}): commit {mine[:7] if mine else '?'}, "
          f"model_version={local.get('model_version', '?')}")
    if not mine:
        print("→ Chưa có model tải bằng pull_model.py. Chạy: python scripts/pull_model.py")
    elif target and mine == target:
        print("→ Đang dùng đúng bản mới nhất của", rev)
    else:
        print("→ Có bản khác trên HF. Cập nhật: python scripts/pull_model.py rồi khởi động lại server.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
