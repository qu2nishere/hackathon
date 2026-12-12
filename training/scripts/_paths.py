"""Cho phép script training import preprocess của server (bản duy nhất)."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "training" / "data"
OUTPUTS = ROOT / "training" / "outputs"
SERVER_MODELS = ROOT / "server" / "models"
sys.path.insert(0, str(ROOT / "server"))

CATEGORIES = [
    "none", "impersonation_bank", "impersonation_authority", "impersonation_delivery", "fake_job",
    "investment", "prize_scam", "loan_scam", "borrow_money", "phishing_account", "romance",
    "shopping", "other_scam",
]
