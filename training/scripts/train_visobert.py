"""Fine-tune uitnlp/visobert (binary scam classifier) with class-weighted loss & early stopping.

Compatible with both transformers 4.x (Kaggle) and 5.x (local).
Supports --tiny-offline-test for instant offline dry-run without downloading Hugging Face weights.
"""

from __future__ import annotations

import argparse
import inspect
import json
import os
from pathlib import Path

os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
os.environ.setdefault("USE_TF", "0")
os.environ.setdefault("USE_TORCH", "1")

import numpy as np
import pandas as pd
import torch
from sklearn.metrics import f1_score, precision_score, recall_score
from torch import nn
from torch.utils.data import Dataset
from transformers import (
    AutoModelForSequenceClassification,
    AutoTokenizer,
    DataCollatorWithPadding,
    EarlyStoppingCallback,
    Trainer,
    TrainingArguments,
    XLMRobertaConfig,
    XLMRobertaForSequenceClassification,
)

from evaluate import evaluate_model_on_df, save_predictions
from preprocess import PREPROCESS_VERSION, preprocess


class MessageDataset(Dataset):
    def __init__(
        self,
        texts: list[str],
        labels: list[int],
        tokenizer,
        max_length: int,
        dynamic_padding: bool = False,
    ) -> None:
        self.dynamic_padding = dynamic_padding
        self.encodings = tokenizer(
            texts,
            truncation=True,
            max_length=max_length,
            padding=False if dynamic_padding else "max_length",
        )
        self.labels = labels

    def __len__(self) -> int:
        return len(self.labels)

    def __getitem__(self, idx: int) -> dict[str, object]:
        if self.dynamic_padding:
            item: dict[str, object] = {k: v[idx] for k, v in self.encodings.items()}
            item["labels"] = int(self.labels[idx])
            return item
        item = {k: torch.tensor(v[idx], dtype=torch.long) for k, v in self.encodings.items()}
        item["labels"] = torch.tensor(self.labels[idx], dtype=torch.long)
        return item


class WeightedTrainer(Trainer):
    def __init__(
        self,
        class_weights: torch.Tensor,
        label_smoothing: float = 0.0,
        *args,
        **kwargs,
    ) -> None:
        super().__init__(*args, **kwargs)
        self.class_weights = class_weights
        self.label_smoothing = float(label_smoothing)

    def compute_loss(self, model, inputs, return_outputs=False, **kwargs):
        labels = inputs.pop("labels")
        outputs = model(**inputs)
        logits = outputs.logits
        loss_fct = nn.CrossEntropyLoss(
            weight=self.class_weights.to(logits.device),
            label_smoothing=self.label_smoothing,
        )
        loss = loss_fct(logits.view(-1, 2), labels.view(-1))
        return (loss, outputs) if return_outputs else loss


def _compute_trainer_metrics(eval_pred) -> dict[str, float]:
    logits, labels = eval_pred
    probs = torch.softmax(torch.tensor(logits), dim=-1)[:, 1].numpy()
    preds = (probs >= 0.5).astype(int)
    return {
        "f1": float(f1_score(labels, preds, pos_label=1, zero_division=0)),
        "precision": float(precision_score(labels, preds, pos_label=1, zero_division=0)),
        "recall": float(recall_score(labels, preds, pos_label=1, zero_division=0)),
    }


def _build_training_args(out_dir: Path, args: argparse.Namespace) -> TrainingArguments:
    sig_params = inspect.signature(TrainingArguments.__init__).parameters
    kwargs: dict[str, object] = {
        "output_dir": str(out_dir / "checkpoints"),
        "num_train_epochs": args.epochs,
        "per_device_train_batch_size": args.batch_size,
        "per_device_eval_batch_size": args.batch_size,
        "gradient_accumulation_steps": args.grad_accum,
        "gradient_checkpointing": bool(args.gradient_checkpointing),
        "learning_rate": args.lr,
        "weight_decay": args.weight_decay,
        "warmup_steps": 10 if args.max_steps <= 0 else 0,
        "fp16": bool(args.fp16 and torch.cuda.is_available()),
        "save_strategy": "epoch",
        "load_best_model_at_end": True,
        "metric_for_best_model": "f1",
        "greater_is_better": True,
        "save_total_limit": 2,
        "logging_steps": 10,
        "seed": args.seed,
        "report_to": "none",
    }
    if args.max_steps > 0:
        kwargs["max_steps"] = args.max_steps
        kwargs["save_strategy"] = "no"
        kwargs["load_best_model_at_end"] = False

    eval_key = "eval_strategy" if "eval_strategy" in sig_params else "evaluation_strategy"
    kwargs[eval_key] = "no" if args.max_steps > 0 else "epoch"

    # Drop unsupported keys defensively across transformers versions
    filtered = {k: v for k, v in kwargs.items() if k in sig_params}
    return TrainingArguments(**filtered)


def _predict_in_batches(
    model,
    tokenizer,
    clean_texts: list[str],
    max_length: int,
    batch_size: int,
    device: torch.device,
) -> np.ndarray:
    model.eval()
    all_probs: list[np.ndarray] = []
    with torch.no_grad():
        for i in range(0, len(clean_texts), batch_size):
            batch = clean_texts[i : i + batch_size]
            enc = tokenizer(
                batch,
                truncation=True,
                max_length=max_length,
                padding=True,
                return_tensors="pt",
            )
            enc = {k: v.to(device) for k, v in enc.items()}
            logits = model(**enc).logits
            probs = torch.softmax(logits, dim=-1)[:, 1].cpu().numpy()
            all_probs.append(probs)
    return np.concatenate(all_probs, axis=0) if all_probs else np.array([], dtype=float)


class _SimpleWordTokenizer:
    """Minimal offline tokenizer ONLY used by --tiny-offline-test for zero-network dry-run."""

    def __init__(self, vocab_size: int = 512) -> None:
        self.vocab_size = vocab_size

    def __call__(
        self,
        texts: list[str],
        truncation: bool = True,
        max_length: int = 64,
        padding: str | bool = "max_length",
        return_tensors: str | None = None,
    ):
        ids_list = []
        mask_list = []
        for t in texts:
            toks = [2 + (hash(w) % (self.vocab_size - 4)) for w in t.split()]
            if truncation:
                toks = toks[: max_length - 2]
            ids = [0] + toks + [2]
            ids_list.append(ids)

        pad_len = max_length if padding == "max_length" else max((len(x) for x in ids_list), default=1)
        for idx, ids in enumerate(ids_list):
            mask = [1] * len(ids) + [0] * (pad_len - len(ids))
            ids_list[idx] = ids + [1] * (pad_len - len(ids))
            mask_list.append(mask)

        if return_tensors == "pt":
            return {
                "input_ids": torch.tensor(ids_list, dtype=torch.long),
                "attention_mask": torch.tensor(mask_list, dtype=torch.long),
            }
        return {"input_ids": ids_list, "attention_mask": mask_list}

    def save_pretrained(self, out_dir: Path) -> None:
        Path(out_dir).mkdir(parents=True, exist_ok=True)
        (Path(out_dir) / "offline_tokenizer.json").write_text(
            json.dumps({"vocab_size": self.vocab_size}, indent=2), encoding="utf-8"
        )


def main() -> int:
    parser = argparse.ArgumentParser(description="Fine-tune viSoBERT for Vietnamese scam detection.")
    parser.add_argument("--train", required=True, help="Path to train.csv")
    parser.add_argument("--val", required=True, help="Path to val.csv")
    parser.add_argument("--test", default=None, help="Optional test.csv (ONLY at T+18 lock!).")
    parser.add_argument("--out-dir", required=True, help="Output directory for best model & metrics.")
    parser.add_argument("--model-name", default="uitnlp/visobert", help="HF backbone name.")
    parser.add_argument("--max-length", type=int, default=256)
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--grad-accum", type=int, default=1, help="Gradient accumulation steps (e.g. 4 with batch-size 8 on 4GB GPU).")
    parser.add_argument("--gradient-checkpointing", action="store_true", help="Save VRAM on 4GB GPUs.")
    parser.add_argument("--lr", type=float, default=2e-5)
    parser.add_argument("--weight-decay", type=float, default=0.01)
    parser.add_argument("--label-smoothing", type=float, default=0.0, help="Label smoothing (e.g. 0.1 to prevent over-confidence).")
    parser.add_argument("--dropout", type=float, default=None, help="Override hidden/attention dropout (e.g. 0.2).")
    parser.add_argument("--epochs", type=int, default=5)
    parser.add_argument("--max-steps", type=int, default=-1, help="Set >0 for quick dry-run.")
    parser.add_argument("--patience", type=int, default=2)
    parser.add_argument("--fp16", action="store_true", help="Enable fp16 on CUDA.")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument(
        "--tiny-offline-test",
        action="store_true",
        help="Use a tiny random-init XLM-RoBERTa locally (no internet download) to test training+ONNX pipeline.",
    )
    args = parser.parse_args()

    torch.manual_seed(args.seed)
    np.random.seed(args.seed)

    train_df = pd.read_csv(args.train, dtype=str, keep_default_na=False)
    val_df = pd.read_csv(args.val, dtype=str, keep_default_na=False)

    X_train = [preprocess(t) for t in train_df["text"].tolist()]
    y_train = train_df["label"].astype(int).tolist()
    X_val = [preprocess(t) for t in val_df["text"].tolist()]
    y_val = val_df["label"].astype(int).tolist()

    if args.tiny_offline_test:
        tokenizer = _SimpleWordTokenizer(vocab_size=512)
        cfg = XLMRobertaConfig(
            vocab_size=512,
            hidden_size=64,
            num_hidden_layers=2,
            num_attention_heads=2,
            intermediate_size=128,
            max_position_embeddings=args.max_length + 4,
            num_labels=2,
            id2label={0: "normal", 1: "scam"},
            label2id={"normal": 0, "scam": 1},
        )
        model = XLMRobertaForSequenceClassification(cfg)
    else:
        tokenizer = AutoTokenizer.from_pretrained(args.model_name)
        model_kwargs: dict[str, object] = {
            "num_labels": 2,
            "id2label": {0: "normal", 1: "scam"},
            "label2id": {"normal": 0, "scam": 1},
        }
        if args.dropout is not None:
            model_kwargs["hidden_dropout_prob"] = args.dropout
            model_kwargs["attention_probs_dropout_prob"] = args.dropout
            model_kwargs["classifier_dropout"] = args.dropout
        model = AutoModelForSequenceClassification.from_pretrained(
            args.model_name,
            **model_kwargs,
        )

    use_dynamic_pad = not args.tiny_offline_test
    train_ds = MessageDataset(X_train, y_train, tokenizer, args.max_length, dynamic_padding=use_dynamic_pad)
    val_ds = MessageDataset(X_val, y_val, tokenizer, args.max_length, dynamic_padding=use_dynamic_pad)

    # Balanced class weights: N / (2 * count_c)
    counts = np.bincount(y_train, minlength=2).astype(float)
    counts = np.maximum(counts, 1.0)
    weights = len(y_train) / (2.0 * counts)
    class_weights = torch.tensor(weights, dtype=torch.float)

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    training_args = _build_training_args(out_dir, args)
    callbacks = []
    if args.max_steps <= 0 and args.patience > 0:
        callbacks.append(EarlyStoppingCallback(early_stopping_patience=args.patience))

    trainer_sig = inspect.signature(Trainer.__init__).parameters
    trainer_kwargs: dict[str, object] = {
        "model": model,
        "args": training_args,
        "train_dataset": train_ds,
        "eval_dataset": val_ds,
        "compute_metrics": _compute_trainer_metrics,
        "callbacks": callbacks,
    }
    if not args.tiny_offline_test:
        trainer_kwargs["data_collator"] = DataCollatorWithPadding(
            tokenizer=tokenizer, pad_to_multiple_of=8 if args.fp16 else None
        )
        if "processing_class" in trainer_sig:
            trainer_kwargs["processing_class"] = tokenizer
        elif "tokenizer" in trainer_sig:
            trainer_kwargs["tokenizer"] = tokenizer

    trainer = WeightedTrainer(
        class_weights=class_weights,
        label_smoothing=args.label_smoothing,
        **trainer_kwargs,
    )
    trainer.train()

    best_dir = out_dir / "best_model"
    best_dir.mkdir(parents=True, exist_ok=True)
    trainer.model.save_pretrained(best_dir)
    tokenizer.save_pretrained(best_dir)
    (best_dir / "preprocess_version.txt").write_text(PREPROCESS_VERSION + "\n", encoding="utf-8")
    (best_dir / "labels.json").write_text(
        json.dumps({"0": "normal", "1": "scam"}, indent=2), encoding="utf-8"
    )

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    trainer.model.to(device)

    def predict_proba_fn(clean_texts: list[str]) -> np.ndarray:
        return _predict_in_batches(
            trainer.model, tokenizer, clean_texts, args.max_length, args.batch_size, device
        )

    val_metrics, val_preds = evaluate_model_on_df(val_df, predict_proba_fn)
    save_predictions(val_preds, out_dir / "val_predictions_visobert.csv")

    report: dict[str, object] = {
        "model_type": "tiny_offline_xlmr" if args.tiny_offline_test else args.model_name,
        "hyperparameters": {
            "max_length": args.max_length,
            "batch_size": args.batch_size,
            "lr": args.lr,
            "weight_decay": args.weight_decay,
            "label_smoothing": args.label_smoothing,
            "dropout": args.dropout,
            "epochs": args.epochs,
            "max_steps": args.max_steps,
            "fp16": bool(args.fp16 and torch.cuda.is_available()),
        },
        "train_samples": len(train_df),
        "val": val_metrics,
    }

    if args.test:
        test_df = pd.read_csv(args.test, dtype=str, keep_default_na=False)
        test_metrics, test_preds = evaluate_model_on_df(test_df, predict_proba_fn)
        report["test"] = test_metrics
        save_predictions(test_preds, out_dir / "test_predictions_visobert.csv")

    (out_dir / "metrics_visobert.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    print("=== VISOBERT TRAINING DONE ===")
    print(f"  Best model dir: {best_dir}")
    print(f"  Val F1 (scam) : {val_metrics['overall']['f1_scam']}")
    print(f"  Val Precision : {val_metrics['overall']['precision_scam']}")
    print(f"  Val Recall    : {val_metrics['overall']['recall_scam']}")
    print(f"  Val HardNeg FP: {val_metrics['hard_negatives']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
