# ĐẶC TẢ CHỨC NĂNG OCR — ScamShield (Server) · Bản VietOCR

> **Phạm vi:** phần server, việc **BE-10** trong `document/plan.md` · **Nhánh:** `feature/ocr`
> **Ngày:** 12/12/2026 · **Phiên bản:** 2.1 (**CRAFT + VietOCR**, đã đo trên ảnh thật)
> **Đọc kèm:** `document/document.md` mục 7 (hợp đồng API), 8.2 (pipeline), 8.3 (tiền xử lý) · `docs/adr/004-server-side-decision.md`

---

## 1. Mục tiêu

Kẻ lừa đảo hay gửi **ảnh poster** (tuyển CTV, việc nhẹ lương cao, đầu tư, trúng thưởng) thay cho tin nhắn chữ, để né bộ lọc văn bản. Chức năng OCR đọc chữ trên ảnh và đưa phần chữ đó vào **đúng model và bộ luật đang dùng cho tin nhắn**.

**Tiêu chí thành công cho hackathon**
- Poster lừa đảo trong bộ ảnh kiểm thử (mục 12.2) bị gắn ít nhất mức **"Đáng ngờ"**.
- Poster tuyển dụng hợp pháp **không** bị gắn "Nguy hiểm".
- Thời gian OCR mỗi ảnh p95 ≤ **5 giây** trên CPU (không tính lần nạp model đầu tiên). Chỉ tiêu này được nới từ 3 giây vì CRAFT chậm trên CPU (mục 9).
- Không lưu, không ghi log chữ OCR (mục 10).

## 2. Các quyết định đã chốt

| # | Quyết định | Lý do |
|---|---|---|
| Q1 | **Một model** cho cả tin nhắn và chữ OCR | Sau OCR, poster cũng chỉ là văn bản tiếng Việt. Dữ liệu ít, tách model thì mỗi bên càng ít |
| Q2 | **Không thu thập poster để huấn luyện** trong hackathon | Luồng chạy được không cần dữ liệu poster. Huấn luyện thêm được ghi vào hướng phát triển |
| Q3 | Chỉ chuẩn bị **6–10 ảnh để tự kiểm tra và demo** | Có bằng chứng tính năng hoạt động; phát hiện sớm việc báo nhầm poster hợp pháp |
| Q4 | Toàn bộ xử lý ảnh ở **server** | ADR 004: client mỏng, server quyết định |
| Q5 | **Engine: CRAFT (của EasyOCR) tìm vùng chữ + VietOCR nhận dạng chữ** | VietOCR nhận dạng dấu tiếng Việt tốt hơn. VietOCR **chỉ đọc được từng dòng đã cắt sẵn**, nên cần một bộ tìm vùng chữ. Chọn CRAFT của EasyOCR vì cùng chạy trên PyTorch với VietOCR, không phải cài thêm PaddlePaddle |
| Q6 | **Dự phòng:** VietOCR lỗi hoặc thiếu trọng số → EasyOCR đầy đủ → tắt OCR | Server luôn chạy được, không ném lỗi vì OCR |
| Q7 | Trọng số VietOCR **tải trước một lần**, server nạp từ file | VietOCR mặc định tải cấu hình và trọng số từ `vocr.vn` **mỗi lần khởi động**. Server deploy không nên phụ thuộc vào trang này |
| Q8 | Chữ OCR đi qua bước **làm sạch riêng** (`clean_ocr_text`) rồi mới vào model và luật | OCR hay đọc nhầm `0`→`O`, `1`→`l`, làm bước che số tiền và số điện thoại không nhận ra |
| Q9 | `clean_ocr_text` **chỉ áp dụng cho chữ OCR**, không đổi `clean_text` | Không đổi `PREPROCESS_VERSION`, nhóm model **không phải train lại** vì chức năng này |

## 3. Luồng xử lý

```
Extension ── images[] (base64, ≤ 3 ảnh, cạnh dài ≤ 1280 px) ──► POST /v1/analyze
                                                                    │
server/app/services/images.py   decode_image ── kiểm tra base64, ≤ 2 MB, JPEG/PNG/WebP, ≤ 25 MP
                                     │
                     ┌───────────────┴──────────────────────────────┐
server/.../qr.py     decode_qr                       server/.../ocr.py   OcrEngine
                     │                                 1. CRAFT tìm vùng chữ (canvas_size = OCR_CANVAS_SIZE)
                     │                                 2. Gộp các vùng cùng dòng, sắp trái → phải
                     │                                 3. VietOCR đọc từng vùng → (chữ, độ tin cậy)
                     │                                 4. Bỏ vùng có độ tin cậy < OCR_MIN_CONFIDENCE
                     │                                 5. clean_ocr_text(các dòng) → ocr_text
                     │                                               │
                     │                 ┌─────────────────────────────┼──────────────────┐
                     │                 ▼                             ▼                  ▼
                     │         text_classifier               rules.evaluate_rules   link_extract (khi có ADR 004)
                     ▼                 │                             │                  │
               link trong QR ──────────┴─────────────────────────────┴──────────────────┴──► url_checker
                                                                     ▼
                                                     fusion.fuse (W_IMAGE = 0.7)
                                                                     ▼
                                          AnalyzeResponse.image_analysis[] + risk_level chung
```

**`_analyze_image` trong `pipeline.py` không phải sửa.** Hàm này vẫn gọi `await res.ocr.read(img)` và nhận về `ocr_text` đã làm sạch. Toàn bộ thay đổi nằm trong `ocr.py`, `preprocess.py` và cấu hình.

## 4. Đầu vào

Theo hợp đồng API `document.md` mục 7.1. Phần này **không đổi**.

| Trường | Ràng buộc | Nơi kiểm tra |
|---|---|---|
| `images[].data` | base64 hợp lệ, không có tiền tố `data:` | `images.py` → `400 INVALID_IMAGE` |
| `images[].mime` | `image/jpeg`, `image/png`, `image/webp` | `schemas.py` |
| Số ảnh | 0–3 mỗi tin | `schemas.py` → `422` |
| Kích thước | ≤ 2 MB sau giải mã, ≤ 25 triệu điểm ảnh | `images.py` → `413 PAYLOAD_TOO_LARGE` |

Extension nén ảnh còn cạnh dài 1280 px (`IMAGE_MAX_EDGE`). Ảnh nguồn trên trang chat có thể đã là bản xem trước độ phân giải thấp. Ghi kích thước ảnh nhận được vào bảng ở mục 12.2. Nếu chữ nhỏ bị đọc sót, đề xuất phần Extension tăng lên 1600–1920 px. **Không tự đổi ở server.**

## 5. Engine OCR (`server/app/services/ocr.py`)

### 5.1. Thành phần
| Bước | Thành phần | Ghi chú |
|---|---|---|
| Tìm vùng chữ | **CRAFT** qua `easyocr.Reader(["vi"], recognizer=False).detect()` | Trả các hộp ngang `[x_min, x_max, y_min, y_max]` và vùng xoay (đa giác). Hay **tách một dòng thành nhiều hộp**, ví dụ "Thu nhập 500k" và "- 1tr/ngày" |
| Gộp dòng | `group_lines` | Hai hộp cùng dòng khi tâm theo chiều dọc lệch nhau không quá nửa chiều cao hộp. Sắp trái → phải |
| Nhận dạng | **VietOCR** `Predictor(cfg).predict(crop, return_prob=True)` | Cắt từng hộp, thêm 4 px quanh viền để không cụt dấu tiếng Việt. Tắt `beamsearch` cho nhanh |
| Dự phòng | `easyocr.Reader(["vi", "en"]).readtext()` | Dùng khi thiếu trọng số VietOCR hoặc VietOCR lỗi |

### 5.2. Chọn model VietOCR
| Model | Đặc điểm | Khi nào dùng |
|---|---|---|
| `vgg_transformer` | Chính xác hơn, chậm hơn | **Mặc định.** Dùng nếu đạt chỉ tiêu thời gian ở mục 9 |
| `vgg_seq2seq` | Nhanh hơn, nhẹ hơn | Chuyển sang nếu p95 vượt 5 giây |

So sánh trên là đặc điểm chung của hai model. **Chưa đo trên poster của dự án** (mục 9).

### 5.3. Trọng số và cấu hình VietOCR
- `Cfg.load_config_from_name(...)` của VietOCR **luôn tải cấu hình từ `vocr.vn`**. Trọng số cũng được tải nếu `cfg["weights"]` là URL. **Không dùng cách này ở server.**
- Chạy `scripts/download_vietocr.py` (mục 6.3) **một lần** trên máy có mạng. Script lưu `models/vietocr/config.yml` và `models/vietocr/weights.pth`.
- Server nạp bằng `Cfg.load_config_from_file(...)` và gán `cfg["weights"]` thành đường dẫn file.
- **Khi deploy:** đẩy thư mục `models/vietocr/` lên Hugging Face Hub cùng model văn bản. Server đã tải repo này lúc khởi động (`HF_MODEL_REPO`). Không commit `weights.pth` vào Git (`.gitignore` đã chặn `server/models/*` và `*.pth` cần thêm nếu chưa có).
- Kiểm tra **giấy phép** của VietOCR, trọng số đã huấn luyện sẵn và EasyOCR trong repo gốc trước khi dùng cho bản công khai.

### 5.4. Cài đặt
VietOCR 0.3.13 ghim `pillow==10.2.0`, `imgaug`, `albumentations`… Các gói này chỉ cần khi **huấn luyện** VietOCR. Trên Python mới, `pillow==10.2.0` **không build được**. Vì vậy cài VietOCR **không kèm phụ thuộc** và tự cài đúng những gói cần để nhận dạng (đã thử: chạy được).

`server/requirements-ocr.txt`:
```text
# OCR: CRAFT (EasyOCR) tìm vùng chữ + VietOCR nhận dạng.
# Cài PyTorch bản CPU TRƯỚC, để không kéo vài GB thư viện CUDA:
#   pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
easyocr>=1.7
einops>=0.6
gdown>=4.4            # vietocr import gdown khi khởi động (không dùng để tải)
prefetch_generator>=1.0
pyyaml>=6
# vietocr cài riêng, KHÔNG kèm phụ thuộc:
#   pip install --no-deps vietocr==0.3.13
```

`server/Dockerfile` (thay khối cài OCR hiện tại):
```dockerfile
RUN pip install --no-cache-dir -r requirements.txt \
 && if [ "$WITH_OCR" = "true" ]; then \
      pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu \
      && pip install --no-cache-dir -r requirements-ocr.txt \
      && pip install --no-cache-dir --no-deps vietocr==0.3.13; \
    fi
```
Trọng số CRAFT của EasyOCR được tải từ GitHub lần chạy đầu tiên (khoảng 80 MB). Muốn tránh tải lúc chạy, gọi `easyocr.Reader(["vi"], recognizer=False)` một lần trong bước build Docker.

## 6. Code tham khảo

> **Từ bản 2.1, code trong `server/` là bản đúng.** Code dưới đây là thiết kế ban đầu, giữ lại để tham khảo. Khác biệt chính:
> - Ảnh chụp nghiêng trên 2°: xoay thẳng theo hướng chữ rồi tìm vùng chữ lại.
> - Viền cắt 2 px thay vì 4 px: 4 px hay dính chữ của vùng bên cạnh.
> - Dòng dài hơn 512 px (ở chiều cao 32 px) được cắt đôi tại khoảng trắng, thay vì bị bóp nhỏ.
> - Đọc theo lô và chỉ tính ký tự mới ở mỗi bước. PyTorch dùng tối đa 4 luồng (16 luồng chậm hơn khoảng 5 lần).
> - Mỗi lúc chỉ đọc một ảnh. Gần hết giờ thì trả phần chữ đã đọc được, không bỏ hết.
> - `clean_ocr_text` sửa `https:ll` thành `https://`, và nối mọi dòng thành **một đoạn liền, cách nhau bằng khoảng trắng** (không chèn dấu chấm như mục 6.2).
> - `OCR_CANVAS_SIZE` mặc định là **720** thay vì 960, ưu tiên tốc độ.

> Các đoạn code dưới đây đã chạy kiểm thử trong môi trường ảo (mục 12.1), **trừ phần nạp trọng số VietOCR thật** vì môi trường đó không truy cập được `vocr.vn`. Phần VietOCR được thay bằng bộ nhận dạng giả trong test; CRAFT chạy thật.

### 6.1. `server/app/services/ocr.py` (thay toàn bộ file hiện tại)
```python
"""OCR cho ảnh trong tin nhắn: CRAFT (EasyOCR) tìm vùng chữ → VietOCR nhận dạng từng vùng → ghép dòng.

Đặc tả: qkhoa/ocr.md. Thứ tự engine: VietOCR (+ CRAFT) → EasyOCR đầy đủ (dự phòng) → tắt OCR.
Trọng số VietOCR được tải trước vào OCR_MODEL_DIR (scripts/download_vietocr.py); server KHÔNG gọi
vocr.vn lúc chạy."""

import asyncio
import logging
import threading
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from fastapi.concurrency import run_in_threadpool
from PIL import Image

from app.config import Settings
from app.services.preprocess import clean_ocr_text

log = logging.getLogger("scamshield.ocr")

UPSCALE_BELOW = 480  # chỉ phóng to ×2 ảnh rất nhỏ; CRAFT đã tự co giãn theo OCR_CANVAS_SIZE
BOX_PADDING = 4  # px thêm quanh mỗi vùng chữ khi cắt, tránh cụt dấu tiếng Việt ở mép trên/dưới


@dataclass
class Box:
    x0: int
    x1: int
    y0: int
    y1: int

    @property
    def cy(self) -> float:
        return (self.y0 + self.y1) / 2

    @property
    def h(self) -> int:
        return self.y1 - self.y0


def group_lines(boxes: list[Box]) -> list[list[Box]]:
    """Gộp các vùng chữ cùng một dòng (CRAFT hay tách một dòng thành nhiều vùng), sắp trái → phải."""
    lines: list[list[Box]] = []
    for b in sorted(boxes, key=lambda b: (b.cy, b.x0)):
        if lines:
            last = lines[-1]
            ref = sum(x.cy for x in last) / len(last)
            ref_h = max(x.h for x in last)
            if abs(b.cy - ref) <= 0.5 * max(ref_h, b.h):
                last.append(b)
                continue
        lines.append([b])
    return [sorted(line, key=lambda b: b.x0) for line in lines]


def _to_boxes(horizontal, free, width: int, height: int) -> list[Box]:
    out = [Box(int(x0), int(x1), int(y0), int(y1)) for x0, x1, y0, y1 in horizontal]
    for poly in free:  # vùng chữ xoay → lấy hình chữ nhật bao ngoài
        xs, ys = [p[0] for p in poly], [p[1] for p in poly]
        out.append(Box(int(min(xs)), int(max(xs)), int(min(ys)), int(max(ys))))
    def pad(b: Box) -> Box:
        return Box(max(0, b.x0 - BOX_PADDING), min(width, b.x1 + BOX_PADDING),
                   max(0, b.y0 - BOX_PADDING), min(height, b.y1 + BOX_PADDING))

    return [pad(b) for b in out if b.x1 > b.x0 and b.y1 > b.y0]


class OcrEngine:
    def __init__(self, settings: Settings):
        self.enabled = settings.ocr_enabled
        self.min_confidence = settings.ocr_min_confidence
        self.timeout_s = settings.ocr_timeout_s
        self.model_dir = Path(settings.ocr_model_dir)
        self.canvas_size = settings.ocr_canvas_size
        self._detector = None  # easyocr.Reader (chỉ phát hiện, hoặc đầy đủ khi dự phòng)
        self._recognizer = None  # vietocr Predictor
        self._kind: str | None = None
        self._lock = threading.Lock()
        if self.enabled and not settings.ocr_lazy:
            self._load()

    @property
    def loaded(self) -> bool:
        return self._detector is not None

    @property
    def kind(self) -> str | None:
        return self._kind

    # ---------------- nạp engine ----------------
    def _load(self) -> None:
        with self._lock:
            if self._detector is not None or not self.enabled:
                return
            try:
                self._load_vietocr()
                self._kind = "vietocr"
                log.info("ocr=vietocr+craft")
                return
            except Exception as e:
                log.warning("vietocr_unavailable error=%s", type(e).__name__)
            try:
                import easyocr

                self._detector = easyocr.Reader(["vi", "en"], gpu=False, verbose=False)
                self._recognizer, self._kind = None, "easyocr"
                log.info("ocr=easyocr (fallback)")
            except Exception as e:
                log.warning("no_ocr_engine error=%s — OCR disabled", type(e).__name__)
                self.enabled = False

    def _load_vietocr(self) -> None:
        import easyocr
        from vietocr.tool.config import Cfg
        from vietocr.tool.predictor import Predictor

        cfg_file, weights = self.model_dir / "config.yml", self.model_dir / "weights.pth"
        if not cfg_file.exists() or not weights.exists():
            raise FileNotFoundError(f"thiếu {cfg_file} hoặc {weights} — chạy scripts/download_vietocr.py")
        cfg = Cfg.load_config_from_file(str(cfg_file))  # KHÔNG dùng load_config_from_name (gọi vocr.vn)
        cfg["weights"] = str(weights)
        cfg["device"] = "cpu"
        cfg["cnn"]["pretrained"] = False
        cfg["predictor"]["beamsearch"] = False  # nhanh hơn nhiều trên CPU
        self._recognizer = Predictor(cfg)
        self._detector = easyocr.Reader(["vi"], gpu=False, recognizer=False, verbose=False)

    # ---------------- đọc chữ ----------------
    @staticmethod
    def _prepare(img: Image.Image) -> Image.Image:
        img = img.convert("RGB")
        if min(img.size) < UPSCALE_BELOW:
            img = img.resize((img.width * 2, img.height * 2), Image.LANCZOS)
        return img

    def read_lines(self, img: Image.Image) -> list[tuple[str, float]]:
        """Trả từng dòng chữ kèm độ tin cậy (thấp nhất trong các vùng của dòng)."""
        if not self.enabled:
            return []
        self._load()
        if self._detector is None:
            return []
        img = self._prepare(img)
        arr = np.array(img)
        if self._kind == "easyocr":
            return [(t, float(c)) for _, t, c in self._detector.readtext(arr) if c >= self.min_confidence]

        # canvas_size nhỏ hơn → nhanh hơn nhiều trên CPU (đo: 720 px ≈ 1,3 s; 1280 px ≈ 2,7 s / ảnh, 2 vCPU)
        horizontal, free = self._detector.detect(arr, canvas_size=self.canvas_size)
        boxes = _to_boxes(horizontal[0] if horizontal else [], free[0] if free else [], img.width, img.height)
        lines: list[tuple[str, float]] = []
        for line in group_lines(boxes):
            parts: list[str] = []
            confs: list[float] = []
            for b in line:
                text, prob = self._recognizer.predict(img.crop((b.x0, b.y0, b.x1, b.y1)), return_prob=True)
                if text.strip() and prob >= self.min_confidence:
                    parts.append(text.strip())
                    confs.append(float(prob))
            if parts:
                lines.append((" ".join(parts), min(confs)))
        return lines

    def read_sync(self, img: Image.Image) -> str:
        try:
            return clean_ocr_text([t for t, _ in self.read_lines(img)])
        except Exception as e:
            log.warning("ocr_error error=%s", type(e).__name__)  # không ghi nội dung
            return ""

    async def read(self, img: Image.Image) -> str:
        try:
            return await asyncio.wait_for(run_in_threadpool(self.read_sync, img), timeout=self.timeout_s)
        except TimeoutError:
            log.warning("ocr_timeout timeout_s=%s", self.timeout_s)
            return ""
```

### 6.2. `clean_ocr_text` — thêm vào `server/app/services/preprocess.py`
Chỉ dùng cho chữ OCR, không gọi trong `clean_text`.

**Quy tắc**
1. Chuẩn hoá Unicode NFC, gộp khoảng trắng, bỏ dòng rỗng hoặc ngắn hơn 2 ký tự.
2. Bỏ **dòng trùng** (không phân biệt hoa thường), vì OCR hay đọc lặp chữ to.
3. Sửa ký tự trông giống số **chỉ bên trong cụm số**: `O o D Q → 0`, `l I i | → 1`, `S s → 5`, `B → 8`, `Z z → 2`, `g → 9`. Cụm chỉ được sửa khi bắt đầu bằng chữ số thật, hoặc số chữ số thật không ít hơn số ký tự giống số. Nhờ vậy `So`, `lo`, `Bi`, `SALE50` không bị đổi nhầm.
4. Nối các dòng bằng dấu chấm nếu dòng trước chưa có dấu kết câu.

**Ví dụ (đã chạy thật)**
| Chữ OCR (các dòng) | Sau `clean_ocr_text` | Model nhận (sau `clean_text`) | Luật |
|---|---|---|---|
| `TUYEN CONG TAC VIEN` / `LAM TAI NHA` / `THU NHAP 5OOK/NGAY` / `DAT COC 2OOK` / `DAT COC 2OOK` | `TUYEN CONG TAC VIEN. LAM TAI NHA. THU NHAP 500K/NGAY. DAT COC 200K.` | `tuyen cong tac vien. lam tai nha. thu nhap moneytoken /ngay. dat coc moneytoken .` | `RULE_JOB_OFFER` |
| `Liên hệ Zalo: 09O1234567` / `Lương l5tr/tháng` | `Liên hệ Zalo: 0901234567. Lương 15tr/tháng.` | `liên hệ zalo: phonetoken . lương moneytoken /tháng.` | — |
| `So sánh giá` / `lo lắng` / `Bi bo` | Giữ nguyên, chỉ thêm dấu chấm | — | — |
| `Giá 1.5OO.OOOđ` / `Nạp 2O.OOO đ` | `Giá 1.500.000đ. Nạp 20.000 đ.` | `giá moneytoken . nạp moneytoken .` | — |

```python
import re
import unicodedata

# Ký tự hay bị OCR đọc nhầm khi nằm giữa các chữ số
_DIGIT_LOOKALIKE = str.maketrans({
    "O": "0", "o": "0", "D": "0", "Q": "0", "l": "1", "I": "1", "|": "1", "i": "1",
    "S": "5", "s": "5", "B": "8", "Z": "2", "z": "2", "g": "9",
})
# Cụm "giống số": có ít nhất 1 chữ số thật, gồm chữ số / ký tự giống số / dấu . , (vd 5OOK, 09O1234567, l5tr)
_NUMLIKE_RE = re.compile(
    r"(?<![\w])([0-9OoDQlIi|SsBZzg][0-9OoDQlIi|SsBZzg.,]*)(?=[kK]|tr|TR|Tr|đ|Đ|d|D|[^\w]|$)"
)
_SPACE_RE = re.compile(r"[ \t]+")


def _fix_number(token: str) -> str:
    """Chỉ sửa khi chắc là số: bắt đầu bằng chữ số thật, hoặc chữ số thật không ít hơn ký tự giống số.
    Nhờ vậy 'So', 'lo', 'Bi' (chữ thường) không bị đổi."""
    digits = sum(ch.isdigit() for ch in token)
    lookalikes = sum(1 for ch in token if not ch.isdigit() and ch not in ".,")
    if digits == 0:
        return token
    if token[0].isdigit() or digits >= lookalikes:
        return token.translate(_DIGIT_LOOKALIKE)
    return token


def clean_ocr_text(lines: list[str]) -> str:
    """Ghép các dòng OCR thành một đoạn văn để đưa vào model và luật.
    1) NFC, gộp khoảng trắng, bỏ dòng rỗng / dòng trùng (OCR hay đọc lặp chữ to)
    2) Sửa ký tự giống số bên trong cụm số: 5OOK → 500K, 09O1234567 → 0901234567
    3) Nối các dòng bằng '. ' nếu dòng trước chưa có dấu kết câu, để model thấy ranh giới câu"""
    seen: set[str] = set()
    out: list[str] = []
    for raw in lines:
        line = _SPACE_RE.sub(" ", unicodedata.normalize("NFC", raw or "")).strip()
        if len(line) < 2:
            continue
        key = line.lower()
        if key in seen:
            continue
        seen.add(key)
        out.append(_NUMLIKE_RE.sub(lambda m: _fix_number(m.group(1)), line))
    parts = []
    for line in out:
        parts.append(line if line[-1] in ".!?:;," else line + ".")
    return " ".join(parts)
```

### 6.3. `server/scripts/download_vietocr.py` (chưa chạy thử: cần mạng tới `vocr.vn`)
```python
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
```

## 7. Đầu ra

Giữ nguyên `ImageAnalysis` trong `schemas.py`, **không đổi hợp đồng API**:

| Trường | Ý nghĩa |
|---|---|
| `index` | Thứ tự ảnh trong `images[]` |
| `ocr_text` | Chữ đã qua `clean_ocr_text`. Chỉ trả về cho extension, **không** ghi log, **không** lưu cache |
| `qr_payloads` | Nội dung các mã QR |
| `scam_probability` | Xác suất lừa đảo do model chấm trên `ocr_text`, bằng 0 khi chữ ngắn hơn 10 ký tự hoặc chưa có model |

**Lý do (`reasons`) liên quan tới ảnh**
| Mã | Khi nào | Trọng số |
|---|---|---|
| `IMAGE_OCR_SCAM` | `scam_probability` của ảnh ≥ 0.6 | `W_IMAGE × p` |
| `IMAGE_QR_LINK` | Ảnh có mã QR dẫn tới link | 0.1 |
| `IMAGE_BANK_TRANSFER` | Ảnh có mã QR chuyển khoản (VietQR) | 0.15 |
| Các mã `RULE_*` | Luật khớp trên chữ OCR (vd `RULE_JOB_OFFER`) | Như tin nhắn |

`/health` có thêm thông tin `ocr_loaded`. Có thể bổ sung trường `ocr_engine` (`vietocr`, `easyocr`, hoặc `null`) để biết server đang dùng engine nào. Đây là **thay đổi hợp đồng API**, nếu làm phải cập nhật `document.md` mục 7.4.

**Tổng hợp điểm:** ảnh dùng trọng số riêng `W_IMAGE = 0.7` trong `fusion.py`. Nếu poster hợp pháp bị báo nhầm, **giảm `W_IMAGE`** (ví dụ 0.6) trước khi nghĩ tới cách khác.

## 8. Cấu hình (`server/.env`)

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `OCR_ENABLED` | `true` | Bật hoặc tắt OCR. Tắt thì vẫn đọc QR |
| `OCR_LAZY` | `true` | Nạp model khi có ảnh đầu tiên, server khởi động nhanh |
| `OCR_MIN_CONFIDENCE` | `0.5` | **Mới.** Bỏ vùng chữ có độ tin cậy thấp hơn ngưỡng |
| `OCR_TIMEOUT_S` | `8` | **Mới.** Thời gian tối đa cho một ảnh. Quá giờ trả `""` |
| `OCR_MODEL_DIR` | `./models/vietocr` | **Mới.** Thư mục chứa `config.yml` và `weights.pth` của VietOCR |
| `OCR_CANVAS_SIZE` | `720` | **Mới.** Kích thước khung xử lý của CRAFT. Nhỏ hơn thì nhanh hơn nhưng dễ sót chữ nhỏ |

Thêm 4 biến mới vào `config.py` (`ocr_min_confidence: float = 0.5`, `ocr_timeout_s: float = 8.0`, `ocr_model_dir: str = "./models/vietocr"`, `ocr_canvas_size: int = 960`) và `.env.example`.

## 9. Hiệu năng và tài nguyên (⚠️ rủi ro lớn nhất)

**Số đo CRAFT** (môi trường ảo, 2 vCPU, không GPU, ảnh poster 720×1000):
| `canvas_size` | Thời gian tìm vùng chữ | Số vùng tìm được |
|---|---|---|
| 1280 | khoảng 2,7 giây | 7 |
| 960 | khoảng 2,2 giây | 7 |
| 720 | khoảng 1,3 giây | 7 |

Ảnh 1080×1500 với `canvas_size` mặc định của EasyOCR (2560) mất khoảng 6–6,7 giây.

**Số đo cả luồng** (12/12/2026; 33 ảnh tin lừa đảo lấy từ báo, gồm 2 ảnh minh hoạ; 2.015 từ gõ tay để đối chiếu; CPU 16 luồng trên laptop, không GPU)

| Cách chạy | Đúng từ | Đúng từ có dấu | p50 | p95 |
|---|---|---|---|---|
| Thiết kế ban đầu, `vgg_transformer`, 960 | 89,2% | 87,8% | 4,3 s | 11,7 s |
| Thiết kế ban đầu, `vgg_seq2seq`, 960 (chạy theo lô) | 85,8% | 83,3% | 3,4 s | 9,2 s |
| **Bản 2.1, `vgg_transformer`, 960, 4 luồng** | **93,3%** | **92,1%** | 4,1 s | 7,3 s |
| Bản 2.1, 1280, 4 luồng | 93,0% | 91,7% | 4,7 s | 9,5 s |
| Bản 2.1, 960, 2 luồng | 93,3% | 92,1% | 6,1 s | 10,8 s |
| Bản 2.1, 720, 2 luồng | 92,1% | 90,9% | 4,4 s | 8,2 s |

- RAM đỉnh của riêng OCR: khoảng 1,5 GB (960), 1,2 GB (720), 2,2 GB (1280).
- **Chưa đạt chỉ tiêu p95 ≤ 5 giây** với ảnh nhiều chữ. Mặc định dùng 720 để ưu tiên tốc độ; cần đọc kỹ hơn thì tăng lên 960.
- Các thông số được chọn trên chính 33 ảnh này, nên độ chính xác trên ảnh mới có thể thấp hơn.
- PaddleOCR 3.8 (PP-OCRv6) chưa so được: oneDNN báo lỗi trên máy đo, tắt đi thì quá chậm để chạy hết bộ ảnh.

**RAM đo được** (gói PyTorch có CUDA, bản CPU có thể nhẹ hơn): khoảng 0,7 GB sau khi nạp PyTorch, 1,2 GB sau khi nạp CRAFT, **đỉnh 1,6 GB khi chạy**. Chưa tính VietOCR và phần lõi server.

**Hệ quả**
- Tổng RAM server khi bật OCR **có thể vượt 2 GB**, tức vượt chỉ tiêu NFR-4 trong `document.md`. Kiểm tra giới hạn RAM của gói deploy trước khi chọn. Gói càng ít RAM thì càng nên chạy OCR thành một dịch vụ riêng, hoặc để OCR ở mức P1 và demo bằng máy local.
- Nếu chậm, giảm lần lượt: `OCR_CANVAS_SIZE` xuống 720 → chuyển `vgg_seq2seq` → giới hạn chỉ OCR ảnh đầu tiên của mỗi tin.

## 10. Quyền riêng tư và bảo mật
- **Không ghi log** `ocr_text`, `qr_payloads` hay nội dung ảnh. Log chỉ ghi engine đang dùng, tên lỗi, thời gian.
- Cache kết quả ở server (khi áp ADR 004) **bỏ `ocr_text`** trước khi lưu.
- Ảnh chỉ nằm trong bộ nhớ trong lúc xử lý, **không ghi ra đĩa**.
- Giới hạn kích thước và số điểm ảnh ở `images.py`, chống ảnh "bom giải nén".
- Không dùng chữ OCR từ ảnh người dùng để huấn luyện (Q2).

## 11. Xử lý lỗi

| Tình huống | Hành vi |
|---|---|
| Ảnh không hợp lệ | `400 INVALID_IMAGE` cho cả request |
| Ảnh quá lớn | `413 PAYLOAD_TOO_LARGE` |
| Thiếu `config.yml` / `weights.pth` của VietOCR | Log `vietocr_unavailable`, chuyển sang EasyOCR đầy đủ |
| Không có engine nào | `ocr_text = ""`, vẫn đọc QR, `/health` báo `ocr_loaded: false` |
| OCR quá `OCR_TIMEOUT_S` | `ocr_text = ""` cho ảnh đó, log `ocr_timeout`, phần còn lại của request vẫn xử lý |
| OCR ném lỗi | `ocr_text = ""`, log `ocr_error` kèm tên lỗi (không kèm nội dung) |
| Chữ OCR ngắn hơn 10 ký tự | Không chấm model, không chạy luật cho ảnh đó |
| Chưa có model văn bản (`rules-only`) | Vẫn chạy luật và kiểm tra link trên chữ OCR, `scam_probability = 0` |

Lưu ý: khi quá thời gian, luồng OCR **vẫn chạy nốt trong nền** (Python không dừng được luồng đang chạy), chỉ là kết quả bị bỏ. Đây là lý do nên giữ `OCR_CANVAS_SIZE` nhỏ thay vì chỉ dựa vào timeout.

## 12. Kiểm thử

### 12.1. Test tự động (đã chạy: 22/22 đạt)
**`server/tests/test_ocr_clean.py`** (12 test):
```python
import pytest

from app.services.preprocess import clean_ocr_text


@pytest.mark.parametrize(("lines", "expected"), [
    (["THU NHAP 5OOK/NGAY", "DAT COC 2OOK"], "THU NHAP 500K/NGAY. DAT COC 200K."),
    (["Liên hệ Zalo: 09O1234567"], "Liên hệ Zalo: 0901234567."),
    (["Lương l5tr/tháng"], "Lương 15tr/tháng."),
    (["Giá 1.5OO.OOOđ"], "Giá 1.500.000đ."),
])
def test_fix_digit_lookalikes(lines, expected):
    assert clean_ocr_text(lines) == expected


@pytest.mark.parametrize("word", ["So sánh giá", "lo lắng", "Bi bo", "Mã giảm giá SALE50", "Giờ mở cửa 7h-22h"])
def test_normal_words_untouched(word):
    assert clean_ocr_text([word]) == word + "."


def test_drop_empty_and_duplicate_lines():
    assert clean_ocr_text(["", "  ", "DAT COC 2OOK", "dat coc 2ook", "Nhận việc ngay!"]) == "DAT COC 200K. Nhận việc ngay!"


def test_collapse_spaces_and_keep_punctuation():
    assert clean_ocr_text(["Đặt cọc   200k  nhận việc ngay!"]) == "Đặt cọc 200k nhận việc ngay!"


def test_empty_input():
    assert clean_ocr_text([]) == ""
```

**`server/tests/test_ocr_engine.py`** (10 test). Không cần trọng số VietOCR, dùng bộ nhận dạng giả. Test cuối dùng **CRAFT thật** (bỏ qua nếu chưa cài EasyOCR): poster 5 dòng tạo bằng code phải ra đúng 5 dòng.
```python
"""Test OcrEngine bản VietOCR. Không cần trọng số VietOCR: thay bộ nhận dạng bằng bản giả.
Test có đánh dấu `craft` dùng bộ phát hiện CRAFT thật của EasyOCR (bỏ qua nếu chưa cài)."""
import asyncio
import time

import pytest
from PIL import Image, ImageDraw, ImageFont

from app.config import Settings
from app.services.ocr import Box, OcrEngine, group_lines


def settings(**kw) -> Settings:
    base = {"ocr_enabled": True, "ocr_lazy": True, "ocr_min_confidence": 0.5, "ocr_timeout_s": 2.0}
    return Settings(**{**base, **kw})


class FakeDetector:
    """Trả sẵn 3 dòng; dòng 2 bị tách thành 2 vùng (giống CRAFT thật)."""
    def detect(self, arr, canvas_size=None):
        return [[[10, 300, 10, 60], [10, 150, 100, 140], [170, 320, 102, 142], [10, 250, 200, 240]]], [[]]


class FakeRecognizer:
    def __init__(self, outputs):
        self.outputs, self.i = outputs, 0

    def predict(self, crop, return_prob=False):
        out = self.outputs[self.i % len(self.outputs)]
        self.i += 1
        return out


def engine_with(outputs, **kw) -> OcrEngine:
    e = OcrEngine(settings(**kw))
    e._detector, e._recognizer, e._kind = FakeDetector(), FakeRecognizer(outputs), "vietocr"
    return e


IMG = Image.new("RGB", (800, 800), "white")


def test_group_lines_merges_boxes_on_same_line_left_to_right():
    lines = group_lines([Box(170, 320, 102, 142), Box(10, 300, 10, 60), Box(10, 150, 100, 140)])
    assert [[b.x0 for b in line] for line in lines] == [[10], [10, 170]]


def test_read_lines_joins_boxes_and_keeps_order():
    e = engine_with([("TUYEN CTV", 0.95), ("Thu nhap", 0.9), ("5OOK/ngay", 0.8), ("Dat coc 2OOK", 0.9)])
    assert e.read_lines(IMG) == [("TUYEN CTV", 0.95), ("Thu nhap 5OOK/ngay", 0.8), ("Dat coc 2OOK", 0.9)]


def test_low_confidence_boxes_are_dropped():
    e = engine_with([("TUYEN CTV", 0.95), ("rác", 0.2), ("5OOK/ngay", 0.8), ("mờ", 0.1)])
    assert [t for t, _ in e.read_lines(IMG)] == ["TUYEN CTV", "5OOK/ngay"]


def test_read_returns_cleaned_text():
    e = engine_with([("TUYEN CTV", 0.95), ("Thu nhap", 0.9), ("5OOK/ngay", 0.8), ("Dat coc 2OOK", 0.9)])
    assert asyncio.run(e.read(IMG)) == "TUYEN CTV. Thu nhap 500K/ngay. Dat coc 200K."


def test_error_returns_empty_string():
    class Boom:
        def predict(self, *a, **k):
            raise RuntimeError("boom")
    e = engine_with([("x", 1.0)])
    e._recognizer = Boom()
    assert asyncio.run(e.read(IMG)) == ""


def test_timeout_returns_empty_string():
    class Slow:
        def predict(self, *a, **k):
            time.sleep(1.5)
            return ("x", 1.0)
    e = engine_with([("x", 1.0)], ocr_timeout_s=0.3)
    e._recognizer = Slow()
    t0 = time.perf_counter()
    assert asyncio.run(e.read(IMG)) == ""
    assert time.perf_counter() - t0 < 1.0


def test_disabled_engine():
    e = OcrEngine(settings(ocr_enabled=False))
    assert asyncio.run(e.read(IMG)) == "" and e.loaded is False


def test_missing_vietocr_weights_falls_back_or_disables(tmp_path):
    e = OcrEngine(settings(ocr_model_dir=str(tmp_path)))
    e._load()
    assert e.kind in ("easyocr", None)  # không có trọng số → không dùng VietOCR, không ném lỗi


def test_small_image_is_upscaled():
    assert OcrEngine._prepare(Image.new("RGB", (300, 400))).size == (600, 800)
    assert OcrEngine._prepare(Image.new("RGB", (720, 1280))).size == (720, 1280)


@pytest.mark.craft
def test_real_craft_detector_on_synthetic_poster():
    easyocr = pytest.importorskip("easyocr")
    import glob
    font = glob.glob("/usr/share/fonts/**/DejaVuSans*.ttf", recursive=True)
    if not font:
        pytest.skip("không có font")
    img = Image.new("RGB", (720, 760), "white")
    d = ImageDraw.Draw(img)
    rows = ["TUYỂN CỘNG TÁC VIÊN", "Làm tại nhà 2-3h/ngày", "Thu nhập 500k - 1tr/ngày",
            "Đặt cọc 200k nhận việc", "Zalo: 0901234567"]
    for i, t in enumerate(rows):
        d.text((40, 40 + i * 140), t, fill="black", font=ImageFont.truetype(font[0], 40))
    e = OcrEngine(settings(ocr_timeout_s=60))
    e._detector = easyocr.Reader(["vi"], gpu=False, recognizer=False, verbose=False)
    e._recognizer, e._kind = FakeRecognizer([("chữ", 0.9)]), "vietocr"
    lines = e.read_lines(img)
    assert len(lines) == len(rows)  # mỗi dòng poster thành đúng 1 dòng, dù CRAFT tách vùng
```
Đăng ký nhãn `craft` trong `server/pyproject.toml` để pytest không cảnh báo:
```toml
[tool.pytest.ini_options]
markers = ["craft: cần EasyOCR (CRAFT) thật, chậm"]
```

### 12.2. Bộ ảnh kiểm thử thủ công (6–10 ảnh, không dùng để train)
Lưu ở `qkhoa/ocr_samples/` (thư mục cá nhân, không commit).

| # | Loại | Mô tả ảnh | Mong đợi | Kích thước nhận được | `risk_level` | `ocr_text` đọc đúng? | Thời gian (ms) | Ghi chú |
|---|---|---|---|---|---|---|---|---|
| 1 | Lừa đảo | Poster tuyển CTV, có "đặt cọc" | ≥ suspicious | | | | | |
| 2 | Lừa đảo | Poster "việc nhẹ lương cao", chữ không dấu | ≥ suspicious | | | | | |
| 3 | Lừa đảo | Ảnh chụp tin nhắn giả danh ngân hàng, có link | dangerous | | | | | |
| 4 | Lừa đảo | Ảnh có mã QR dẫn tới link lạ | ≥ suspicious | | | | | |
| 5 | Lừa đảo | Poster đầu tư "lợi nhuận 30%/tháng" | ≥ suspicious | | | | | |
| 6 | Hợp pháp | Poster tuyển nhân viên quán cà phê | safe | | | | | |
| 7 | Hợp pháp | Thông báo tuyển dụng của công ty | safe | | | | | |
| 8 | Hợp pháp | Ảnh menu, bảng giá có số tiền | safe | | | | | |
| 9 | Hợp pháp | Ảnh chụp màn hình chat bình thường | safe | | | | | |
| 10 | Khác | Ảnh không có chữ (phong cảnh) | safe, `ocr_text = ""` | | | | | |

Gửi thử nhanh một ảnh:
```bash
python - qkhoa/ocr_samples/1.jpg <<'EOF'
import base64, httpx, sys
from PIL import Image
path = sys.argv[1]
print("kích thước:", Image.open(path).size)
data = base64.b64encode(open(path, "rb").read()).decode()
r = httpx.post("http://localhost:8000/v1/analyze", timeout=60,
               json={"platform": "zalo", "images": [{"data": data, "mime": "image/jpeg"}]}).json()
print(r["risk_level"], r["risk_score"], [x["code"] for x in r["reasons"]])
print(r["image_analysis"][0]["ocr_text"][:300], "|", r["processing_ms"], "ms")
EOF
```

### 12.3. Tiêu chí nghiệm thu BE-10
- [ ] `pytest -q` và `ruff check app tests` sạch, gồm `test_ocr_clean.py` và `test_ocr_engine.py`
- [ ] Đã tải trọng số VietOCR, server log `ocr=vietocr+craft` khi gặp ảnh đầu tiên
- [ ] Ảnh 1–5 ở mục 12.2 đạt mức mong đợi; ảnh 6–9 không bị "Nguy hiểm"
- [ ] p95 thời gian xử lý mỗi ảnh ≤ 5 giây (không tính lần nạp đầu)
- [ ] RAM server khi bật OCR nằm trong giới hạn gói deploy
- [ ] Log không chứa `ocr_text`
- [ ] Test chung với phần Extension (EXT-11): ảnh thật từ trang chat tới được server

## 13. Danh sách việc

| # | Việc | File | Tiến độ | Ghi chú |
|---|---|---|---|---|
| 1 | Thêm `clean_ocr_text` + test | `preprocess.py`, `tests/test_ocr_clean.py` | ✅ | Code ở mục 6.2 và 12.1, đã chạy |
| 2 | Thay `ocr.py` bằng bản CRAFT + VietOCR + test | `ocr.py`, `tests/test_ocr_engine.py` | ✅ | Code ở mục 6.1, đã chạy với CRAFT thật + bộ nhận dạng giả |
| 3 | Thêm 4 biến cấu hình | `config.py`, `.env.example` | ✅ | Mục 8 |
| 4 | Cập nhật `requirements-ocr.txt`, `Dockerfile`; thêm `*.pth` vào `.gitignore` | | ✅ | Mục 5.4. Dùng PyTorch bản CPU |
| 5 | **Tải trọng số VietOCR, đo thời gian và RAM thật** | `scripts/download_vietocr.py` | ✅ | **Làm đầu tiên.** Quyết định `vgg_transformer` hay `vgg_seq2seq`, và `OCR_CANVAS_SIZE` |
| 6 | Đẩy `models/vietocr/` lên Hugging Face Hub | | ⬜ | Deploy không phụ thuộc `vocr.vn` |
| 7 | Chạy bộ ảnh mục 12.2, điền bảng | `qkhoa/ocr_samples/` | ⬜ | |
| 8 | Tinh chỉnh `W_IMAGE` nếu báo nhầm poster hợp pháp | `fusion.py` | ⬜ | Chỉ đổi khi có số liệu từ mục 12.2 |
| 9 | Trích link từ chữ OCR | `pipeline.py` | ⬜ | Làm cùng lúc áp ADR 004 (BE-14) |
| 10 | Test chung với Extension (EXT-11) | — | ⬜ | Ảnh khác nguồn có thể bị trình duyệt chặn khi chuyển base64 |
| 11 | Cập nhật `document/plan.md` dòng BE-10 và chỉ tiêu RAM/thời gian trong `document.md` | | ✅ | Đổi PaddleOCR → CRAFT + VietOCR |

## 14. Ngoài phạm vi (ghi vào hướng phát triển trên slide)
- Huấn luyện thêm model trên dữ liệu poster (`source=ocr`): sửa `clean.py`, `split.py`, `evaluate.py`, giả lập nhiễu OCR, thu thập poster thật.
- Chạy VietOCR theo lô (nhiều vùng chữ một lần) hoặc xuất sang ONNX để nhanh hơn trên CPU.
- Model đa phương thức dùng cả bố cục và hình ảnh, ví dụ dòng LayoutLM.
- Phát hiện ảnh chụp màn hình biên lai chuyển khoản giả.

## 15. Nhật ký thay đổi
| Ngày | Phiên bản | Nội dung |
|---|---|---|
| 12/12/2026 | 2.1 | Cài đặt vào server, đo trên 33 ảnh thật, chọn `vgg_transformer` + 720. Các thay đổi so với thiết kế: đầu mục 6 |
| 12/12/2026 | 2.0 | Chuyển engine từ PaddleOCR sang **CRAFT (EasyOCR) + VietOCR**. Thêm cách tải trước trọng số, số đo hiệu năng CRAFT, 4 biến cấu hình mới, test engine. Nới chỉ tiêu thời gian lên 5 giây/ảnh |
| 12/12/2026 | 1.0 | Bản đầu, dùng PaddleOCR |
