"""End-to-end dry-run for Person B's ML pipeline.

Generates a synthetic Vietnamese test dataset covering all edge cases:
- Scam categories, normal chat, and hard negatives
- Exact duplicates & near-duplicates (tests group_id anti-leakage)
- Appendix A sample (must be dropped by clean.py)
- needs_review=1 sample (must be dropped by clean.py)
- needs_review=1 + train_only=1 sample (must be kept, ONLY in train.csv)
- team_written & synthetic samples (must ONLY go to train.csv)

Runs: clean.py -> split.py -> train_baseline.py -> train_visobert.py -> export_onnx.py
and verifies standalone server-style loading of baseline.joblib + model.onnx.
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

import joblib
import numpy as np
import onnxruntime as ort
import pandas as pd

from clean import APPENDIX_A_MESSAGES, SCHEMA_COLUMNS
from preprocess import preprocess

SCRIPTS_DIR = Path(__file__).resolve().parent
TRAIN_ONLY_DRAFT_TEXT = "Nhãn nháp chưa duyệt: mời góp vốn lãi cao, nhắn riêng để vào nhóm kín"


def generate_dummy_dataset(out_csv: Path) -> None:
    rows: list[dict[str, object]] = []

    scam_templates = [
        ("fake_job", "zalo", "Tuyển CTV chốt đơn online tại nhà hoa hồng 20%, cần nạp trước {amt} để kích hoạt tài khoản {idx}"),
        ("fake_job", "messenger", "Shop cần người đánh giá sản phẩm ngày kiếm 500k, đóng cọc {amt} vào stk {acc} để nhận đơn #{idx}"),
        ("impersonation_bank", "sms", "Vietcombank thong bao tai khoan {acc} bi tam khoa, xac minh ngay tai https://vcb-check-{idx}.top"),
        ("impersonation_bank", "sms", "BIDV canh bao dang nhap la, vui long cap nhat bao mat tai http://bidv-secure-{idx}.xyz trong 2h"),
        ("impersonation_authority", "zalo", "Cán bộ công an điều tra thông báo bạn liên quan vụ án số {idx}, chuyển {amt} vào tài khoản tạm giữ {acc}"),
        ("phishing_account", "telegram", "Bạn ơi đọc giúp mình mã OTP 6 số vừa gửi về máy với, mình bấm nhầm sdt {phone} lần {idx}"),
        ("borrow_money", "messenger", "Em ơi chị đang kẹt gấp, ck giúp chị {amt} vào stk {acc}, tối chị gửi lại liền nha, máy hỏng ko nghe được ({idx})"),
        ("prize_scam", "sms", "Chuc mung sdt {phone} trung thuong iPhone 16 dot {idx}, dong phi ho so {amt} de nhan qua"),
        ("impersonation_delivery", "zalo", "Đơn hàng #{idx} bị lỗi địa chỉ, thanh toán phí giao lại {amt} tại link https://ghn-giaolai-{idx}.click"),
        ("loan_scam", "sms", "Vay nhanh 50tr khong the chap lai suat 0%, ket ban zalo {phone} de duyet ho so #{idx}"),
    ]

    normal_templates = [
        (0, "zalo", "Chiều nay {idx}h đi uống cà phê gần trường không mày ơi"),
        (0, "messenger", "Nhớ gửi slide thuyết trình nhóm môn học trước {idx}h tối nay nha"),
        (0, "discord", "Tối nay ae có vào làm bài tập lớn phần {idx} không, tao đẩy code lên github rồi"),
        (0, "zalo", "Hôm nay trời mát quá, lát ra công viên chạy bộ vòng {idx} nhé"),
        (0, "messenger", "Mày ăn cơm chưa, tí qua nhà tao lấy quyển sách số {idx} nhé"),
        # Hard negatives (is_hard_negative=1)
        (1, "sms", "TK {acc} +{amt} luc 10:15 12/12. SD: 5,430,000VND. ND: tien an trua dot {idx}"),
        (1, "sms", "Ma OTP cua ban la 48291{idx}. Khong chia se ma nay cho bat ky ai. LH 1900545413"),
        (1, "messenger", "Tối qua tao mượn mày {amt}, tao ck trả vào stk {acc} rồi nhé, check giùm đợt {idx}"),
        (1, "zalo", "Cho tao mượn tạm {amt} mua cơm trưa mai trả nha, quên mang ví rồi #{idx}"),
        (1, "sms", "Shopee: Don hang #{idx}2412 dang duoc giao, theo doi tai https://shopee.vn/order/{idx}"),
        (1, "sms", "Viettel KM: Tang 20% gia tri the nap ngay {idx}/12, chi tiet tai https://viettel.vn"),
    ]

    # 60 real scams + 66 real normals (including 36 hard negatives)
    for i in range(6):
        amt = f"{150 + i * 50}k"
        acc = f"1029384756{i:02d}"
        phone = f"09123456{i:02d}"
        for j, (cat, plat, tmpl) in enumerate(scam_templates):
            idx = i * 10 + j + 1
            rows.append(
                {
                    "id": "",
                    "text": tmpl.format(amt=amt, acc=acc, phone=phone, idx=idx),
                    "label": 1,
                    "category": cat,
                    "source": "public_dataset" if plat == "sms" else "community",
                    "platform": plat,
                    "has_link": "",
                    "is_hard_negative": 0,
                    "annotator": "A",
                    "source_url": "",
                    "needs_review": 0,
                    "group_id": "",
                }
            )

        for j, (is_hn, plat, tmpl) in enumerate(normal_templates):
            idx = i * 11 + j + 1
            rows.append(
                {
                    "id": "",
                    "text": tmpl.format(amt=amt, acc=acc, phone=phone, idx=idx),
                    "label": 0,
                    "category": "none",
                    "source": "public_dataset" if plat == "sms" else "community",
                    "platform": plat,
                    "has_link": "",
                    "is_hard_negative": is_hn,
                    "annotator": "B",
                    "source_url": "",
                    "needs_review": 0,
                    "group_id": "",
                }
            )

    # Edge cases to verify clean.py & split.py rules
    # 1. Exact duplicate of first scam
    rows.append(dict(rows[0]))
    # 2. Near-duplicate of first scam (differs only slightly)
    near_dup = dict(rows[0])
    near_dup["text"] = rows[0]["text"] + " nhé bạn"
    rows.append(near_dup)
    # 3. Appendix A message (MUST be dropped)
    rows.append(
        {
            "id": "",
            "text": APPENDIX_A_MESSAGES[0],
            "label": 1,
            "category": "fake_job",
            "source": "community",
            "platform": "zalo",
            "has_link": "",
            "is_hard_negative": 0,
            "annotator": "A",
            "source_url": "",
            "needs_review": 0,
            "group_id": "",
        }
    )
    # 4. needs_review=1 message (MUST be dropped)
    rows.append(
        {
            "id": "",
            "text": "Tin nhắn phân vân chưa chốt nhãn có cần xem lại không",
            "label": 1,
            "category": "other_scam",
            "source": "community",
            "platform": "zalo",
            "has_link": "",
            "is_hard_negative": 0,
            "annotator": "A",
            "source_url": "",
            "needs_review": 1,
            "group_id": "",
        }
    )
    # 5. needs_review=1 but train_only=1 (MUST only appear in train.csv)
    rows.append({**rows[-1], "text": TRAIN_ONLY_DRAFT_TEXT, "train_only": 1})
    # 6. Synthetic & team_written samples (MUST only appear in train.csv)
    for k in range(10):
        rows.append(
            {
                "id": "",
                "text": f"Tin synthetic tuyen CTV nhan hoa hong cao nap {k + 1}00k truoc khi lam viec ma {k}",
                "label": 1,
                "category": "fake_job",
                "source": "synthetic",
                "platform": "zalo",
                "has_link": "",
                "is_hard_negative": 0,
                "annotator": "A",
                "source_url": "",
                "needs_review": 0,
                "group_id": "",
            }
        )
    for k in range(4):
        rows.append(
            {
                "id": "",
                "text": f"Tin team_written gia danh cong an yeu cau chuyen tien xac minh vu an so {k}",
                "label": 1,
                "category": "impersonation_authority",
                "source": "team_written",
                "platform": "zalo",
                "has_link": "",
                "is_hard_negative": 0,
                "annotator": "A",
                "source_url": "",
                "needs_review": 0,
                "group_id": "",
            }
        )

    out_csv.parent.mkdir(parents=True, exist_ok=True)
    pd.DataFrame(rows, columns=SCHEMA_COLUMNS).to_csv(out_csv, index=False, encoding="utf-8")


def _run(cmd: list[str]) -> None:
    print(f"\n>>> Running: {' '.join(cmd)}")
    subprocess.run(cmd, check=True)


def main() -> int:
    parser = argparse.ArgumentParser(description="Run full end-to-end dry-run of Person B's ML pipeline.")
    parser.add_argument(
        "--work-dir",
        default=str(SCRIPTS_DIR.parent / "data" / "_dry_run_tmp"),
        help="Temporary working directory for dry-run outputs.",
    )
    parser.add_argument(
        "--use-real-visobert",
        action="store_true",
        help="Download and dry-run with real uitnlp/visobert (2 steps) instead of tiny offline model.",
    )
    parser.add_argument(
        "--keep-artifacts",
        action="store_true",
        help="Keep temporary dry-run directory after completion.",
    )
    args = parser.parse_args()

    work_dir = Path(args.work_dir)
    if work_dir.exists():
        shutil.rmtree(work_dir)
    work_dir.mkdir(parents=True, exist_ok=True)

    try:
        raw_csv = work_dir / "raw_dummy.csv"
        cleaned_csv = work_dir / "cleaned.csv"
        splits_dir = work_dir / "splits"
        baseline_dir = work_dir / "baseline_out"
        visobert_dir = work_dir / "visobert_out"
        onnx_dir = work_dir / "onnx_out"

        # 1. Generate dummy data
        generate_dummy_dataset(raw_csv)
        print(f"Generated dummy dataset: {raw_csv}")

        # 2. Clean
        _run(
            [
                sys.executable,
                str(SCRIPTS_DIR / "clean.py"),
                "--inputs",
                str(raw_csv),
                "--output",
                str(cleaned_csv),
            ]
        )

        # 3. Split
        _run(
            [
                sys.executable,
                str(SCRIPTS_DIR / "split.py"),
                "--input",
                str(cleaned_csv),
                "--out-dir",
                str(splits_dir),
            ]
        )

        split_texts = {
            name: pd.read_csv(splits_dir / f"{name}.csv")["text"].tolist()
            for name in ("train", "val", "test")
        }
        assert TRAIN_ONLY_DRAFT_TEXT in split_texts["train"], "train_only draft row missing from train!"
        assert TRAIN_ONLY_DRAFT_TEXT not in split_texts["val"] + split_texts["test"]

        # 4. Train baseline
        _run(
            [
                sys.executable,
                str(SCRIPTS_DIR / "train_baseline.py"),
                "--train",
                str(splits_dir / "train.csv"),
                "--val",
                str(splits_dir / "val.csv"),
                "--test",
                str(splits_dir / "test.csv"),
                "--out-dir",
                str(baseline_dir),
                "--min-df",
                "2",
            ]
        )

        # 5. Train viSoBERT (dry-run: 2 steps for tiny offline, 15 steps for real visobert)
        visobert_cmd = [
            sys.executable,
            str(SCRIPTS_DIR / "train_visobert.py"),
            "--train",
            str(splits_dir / "train.csv"),
            "--val",
            str(splits_dir / "val.csv"),
            "--out-dir",
            str(visobert_dir),
            "--batch-size",
            "8",
            "--max-length",
            "64",
            "--max-steps",
            "15" if args.use_real_visobert else "2",
        ]
        if not args.use_real_visobert:
            visobert_cmd.append("--tiny-offline-test")
        _run(visobert_cmd)

        # 6. Export ONNX INT8 & verify parity (< 0.02)
        _run(
            [
                sys.executable,
                str(SCRIPTS_DIR / "export_onnx.py"),
                "--model-dir",
                str(visobert_dir / "best_model"),
                "--val",
                str(splits_dir / "val.csv"),
                "--out-dir",
                str(onnx_dir),
                "--max-length",
                "64",
            ]
        )

        # 7. Simulate server-side loading of baseline.joblib & model.onnx
        print("\n>>> Verifying server-side inference contract...")
        model = joblib.load(baseline_dir / "baseline.joblib")
        demo_texts = [
            "Tuyển CTV nạp trước 200k để kích hoạt tài khoản",
            "Tối qua tao mượn mày 200k, tao ck trả rồi nhé",
        ]
        cleaned_demo = [preprocess(t) for t in demo_texts]
        probs = model.predict_proba(cleaned_demo)[:, 1]
        for t, p in zip(demo_texts, probs):
            print(f"  [Baseline] p_scam={p:.4f} | {t}")
        assert probs[0] > probs[1], "Expected scam sample to score higher than normal sample!"

        session = ort.InferenceSession(str(onnx_dir / "model.onnx"), providers=["CPUExecutionProvider"])
        dummy_out = session.run(
            ["logits"],
            {
                "input_ids": np.array([[0, 5, 6, 7, 2, 1], [0, 8, 9, 2, 1, 1]], dtype=np.int64),
                "attention_mask": np.array([[1, 1, 1, 1, 1, 0], [1, 1, 1, 1, 0, 0]], dtype=np.int64),
            },
        )[0]
        assert dummy_out.shape == (2, 2), f"Unexpected ONNX output shape: {dummy_out.shape}"
        print(f"  [ONNX] Loaded model.onnx successfully, output shape={dummy_out.shape}")

        print("\n=== ALL DRY-RUN CHECKS PASSED ===")
        return 0
    finally:
        if not args.keep_artifacts and work_dir.exists():
            shutil.rmtree(work_dir)
            print(f"Cleaned up temporary dry-run directory: {work_dir}")


if __name__ == "__main__":
    raise SystemExit(main())
