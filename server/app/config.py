from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: str = "dev"
    hf_model_repo: str = ""
    hf_model_revision: str = ""  # tag/nhánh/commit trên HF Hub, vd "v3"; trống = main
    hf_token: str = ""
    hf_download_on_start: bool = False  # true = tải/cập nhật model từ HF mỗi lần khởi động
    # >0 = kiểm tra HF mỗi N phút; có commit mới thì tải và đổi model ngay, không cần khởi động lại
    hf_auto_update_minutes: int = 0
    model_dir: str = "./models"
    baseline_path: str = "./models/baseline.joblib"
    model_backend: Literal["auto", "onnx", "baseline", "ensemble"] = "auto"
    ensemble_onnx_weight: float = Field(0.5, ge=0, le=1)  # the rest goes to the baseline
    onnx_precision: Literal["int8", "fp32"] = "int8"
    max_seq_len: int = 256
    ai_image_enabled: bool = True  # CLIP: ảnh có do AI tạo không (models/ai_image/ai_image.onnx)
    ai_image_threshold: float = 0.0  # >0 = ghi đè ngưỡng trong ai_image_meta.json
    ocr_enabled: bool = True
    ocr_lazy: bool = True
    ocr_min_confidence: float = 0.5
    ocr_timeout_s: float = 8.0
    ocr_model_dir: str = "./models/vietocr"
    ocr_canvas_size: int = 720
    gsb_api_key: str = ""
    whois_enabled: bool = True
    network_checks: bool = True
    rate_limit: str = "300/minute"
    client_api_keys: str = ""
    cors_allow_origins: str = ""
    log_level: str = "INFO"
    feedback_dir: str = "./feedback"
    max_body_bytes: int = 8 * 1024 * 1024

    @property
    def api_keys(self) -> set[str]:
        return {k.strip() for k in self.client_api_keys.split(",") if k.strip()}

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.cors_allow_origins.split(",") if o.strip()]

    @property
    def is_dev(self) -> bool:
        return self.app_env == "dev"


@lru_cache
def get_settings() -> Settings:
    return Settings()
