"""Fine-tune PhoBERT / viSoBERT phân loại nhị phân.
Ví dụ: python training/scripts/finetune_transformer.py --model vinai/phobert-base
       python training/scripts/finetune_transformer.py --model uitnlp/visobert --out training/outputs/visobert"""
import argparse
import json

import numpy as np
import pandas as pd
import torch
from _paths import DATA, OUTPUTS
from datasets import Dataset
from sklearn.metrics import f1_score, precision_score, recall_score, roc_auc_score
from transformers import (AutoModelForSequenceClassification, AutoTokenizer, DataCollatorWithPadding,
                          EarlyStoppingCallback, Trainer, TrainingArguments)

from app.services.preprocess import PREPROCESS_VERSION, clean_text


def parse_args():
    p = argparse.ArgumentParser()
    p.add_argument("--model", default="vinai/phobert-base")
    p.add_argument("--out", default=str(OUTPUTS / "phobert"))
    p.add_argument("--epochs", type=int, default=5)
    p.add_argument("--lr", type=float, default=2e-5)
    p.add_argument("--bs", type=int, default=32)
    p.add_argument("--max-len", type=int, default=256)
    return p.parse_args()


class WeightedTrainer(Trainer):
    def __init__(self, *a, class_weights: torch.Tensor, **kw):
        super().__init__(*a, **kw)
        self.class_weights = class_weights

    def compute_loss(self, model, inputs, return_outputs=False, **kwargs):
        labels = inputs.pop("labels")
        outputs = model(**inputs)
        loss = torch.nn.functional.cross_entropy(outputs.logits, labels, weight=self.class_weights.to(outputs.logits.device))
        return (loss, outputs) if return_outputs else loss


def main() -> None:
    args = parse_args()
    segment = "phobert" in args.model.lower()  # PhoBERT cần tách từ, viSoBERT thì không
    tok = AutoTokenizer.from_pretrained(args.model)

    def load(split: str) -> Dataset:
        df = pd.read_csv(DATA / "processed" / f"{split}.csv")
        texts = df["text"].astype(str).map(lambda t: clean_text(t, segment=segment))
        ds = Dataset.from_dict({"text": texts.tolist(), "labels": df["label"].astype(int).tolist()})
        return ds.map(lambda b: tok(b["text"], truncation=True, max_length=args.max_len), batched=True)

    train, val, test = load("train"), load("val"), load("test")
    counts = np.bincount(train["labels"], minlength=2)
    class_weights = torch.tensor(counts.sum() / (2 * counts), dtype=torch.float)

    def compute_metrics(eval_pred):
        logits, labels = eval_pred
        prob = torch.softmax(torch.tensor(logits), dim=-1)[:, 1].numpy()
        pred = (prob >= 0.5).astype(int)
        return {"f1": f1_score(labels, pred), "precision": precision_score(labels, pred),
                "recall": recall_score(labels, pred), "roc_auc": roc_auc_score(labels, prob)}

    model = AutoModelForSequenceClassification.from_pretrained(
        args.model, num_labels=2, id2label={0: "normal", 1: "scam"}, label2id={"normal": 0, "scam": 1})
    targs = TrainingArguments(
        output_dir=args.out, eval_strategy="epoch", save_strategy="epoch", load_best_model_at_end=True,
        metric_for_best_model="f1", greater_is_better=True, learning_rate=args.lr,
        per_device_train_batch_size=args.bs, per_device_eval_batch_size=args.bs * 2,
        num_train_epochs=args.epochs, warmup_ratio=0.1, weight_decay=0.01,
        fp16=torch.cuda.is_available(), save_total_limit=2, report_to="none", seed=42,
    )
    trainer = WeightedTrainer(
        model=model, args=targs, train_dataset=train, eval_dataset=val,
        data_collator=DataCollatorWithPadding(tok), compute_metrics=compute_metrics,
        callbacks=[EarlyStoppingCallback(early_stopping_patience=2)], class_weights=class_weights,
    )
    trainer.train()
    test_metrics = trainer.evaluate(test, metric_key_prefix="test")
    print(json.dumps(test_metrics, indent=2))

    best = f"{args.out}/best"
    trainer.save_model(best)
    tok.save_pretrained(best)
    with open(f"{best}/labels.json", "w") as f:
        json.dump({"binary": ["normal", "scam"], "category": []}, f)
    with open(f"{best}/preprocess_config.json", "w") as f:
        json.dump({"version": PREPROCESS_VERSION, "segment": segment, "base_model": args.model}, f)
    with open(f"{best}/metrics.json", "w") as f:
        json.dump(test_metrics, f, indent=2)
    print(f"Đã lưu model tốt nhất vào {best}")


if __name__ == "__main__":
    main()
