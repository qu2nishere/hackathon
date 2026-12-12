# KẾ HOẠCH & TIẾN ĐỘ DỰ ÁN — ScamShield (Hackathon 2026)

> **Cập nhật lần cuối:** 12/12/2026 13:29
> **Đọc kèm:** [document.md](document.md) (đặc tả, backlog mục 14.3) · [ke-hoach-ml-2-nguoi.md](ke-hoach-ml-2-nguoi.md) (lịch chi tiết nhóm model) · [codebase.md](codebase.md) (code mẫu đã kiểm thử) · [../PROGRESS.md](../PROGRESS.md) (ghi chú bàn giao từng phiên)

---

## 0. Cách dùng

- **Cập nhật ngay** khi bắt đầu, xong, hoặc bị chặn một việc. Sửa cả cột *Tiến độ* và *Ghi chú*, rồi cập nhật bảng tổng quan ở mục 1.
- Mỗi việc có **tiêu chí xong** rõ ràng. Chỉ đánh ✅ khi đạt đủ tiêu chí (đã chạy test hoặc đã thử trên trang thật), không đánh theo cảm giác.
- Bị chặn quá 30 phút → đánh ⛔, ghi lý do và phần cần hỗ trợ, báo ngay trong nhóm chat.
- Mã việc (EXT-xx, BE-xx, ML-xx) khớp với backlog `document.md` mục 14.3 và tên nhánh Git (`feat/EXT-04-discord-adapter`).
- **Mốc giờ T+**: dùng chung mốc của nhóm model. **T+0 = ____ giờ ngày ____** (điền giờ thật để cả nhóm cùng nhìn một đồng hồ). Hết giờ ở T+22.

| Ký hiệu tiến độ | Ý nghĩa |
|---|---|
| ✅ Xong | Đạt tiêu chí xong |
| 🟡 Có khung | Code đã có trong repo (từ bộ khung), test tự động đạt, nhưng **chưa kiểm tra trên môi trường thật** |
| 🔄 Đang làm | Đã bắt đầu và đang làm |
| ⬜ Chưa làm | Chưa ai bắt đầu |
| ⛔ Bị chặn | Đang chờ việc khác hoặc gặp lỗi chưa gỡ được |
| ✂️ Cắt | Quyết định bỏ để kịp giờ (ghi lý do) |

| Ưu tiên | Ý nghĩa |
|---|---|
| **P0** | Bắt buộc cho demo |
| **P1** | Nên có |
| **P2** | Làm nếu còn thời gian |

---

## 1. Tổng quan tiến độ

### 1.1. Theo thành phần
| Thành phần | ✅ Xong | 🟡 Có khung | 🔄 Đang làm | ⬜ Chưa làm | ⛔ Bị chặn | Tổng | Ghi chú nhanh |
|---|---:|---:|---:|---:|---:|---:|---|
| **Extension** | 1 | 13 | 0 | 4 | 0 | 18 | Code khung chạy được trong Chrome với trang giả lập; selector chưa kiểm tra trên trang thật; chưa chuyển sang ADR 004 |
| **Server** | 5 | 6 | 0 | 6 | 1 | 18 | 34 test đạt; chưa chuyển sang ADR 004; chưa deploy; chờ baseline |
| **Kaggle / Model** | 2 | 0 | 6 | 13 | 0 | 21 | Đã có bộ script và dữ liệu bản 1 (bàn giao riêng, không nằm trên git); còn thiếu chat đời thường thật |

### 1.2. Mốc chung
| Mốc | Nội dung | Hạn | Extension | Server | Model | Trạng thái |
|---|---|---|---|---|---|---|
| **M0** | Khung repo, tài liệu, hợp đồng API | — | ✅ | ✅ | ✅ | ✅ Xong |
| **M1** | Luồng end-to-end: Discord/Telegram → server (luật + kiểm tra link) → badge | T+4 | 🟡 | 🟡 | — | 🔄 Chạy được trên trang giả lập, chưa thử trang thật |
| **M1.5** | Chuyển sang kiến trúc ADR 004 (client mỏng, server quyết định) | T+5 | ⬜ | ⬜ | ⬜ train lại | ⬜ Code mẫu đã kiểm thử, chờ áp vào repo |
| **M2** | Baseline thật trên server + server deploy HTTPS | T+8 | — | ⬜ | ⬜ | ⬜ |
| **M3** | viSoBERT ONNX (nếu đạt điều kiện T+13) + OCR/QR | T+13 | — | ⬜ | ⬜ | ⬜ |
| **M4** | Zalo, Messenger, ảnh, popup/options, báo sai | T+16 | ⬜ | — | — | ⬜ |
| **M5** | **Khoá tính năng và model**, chạy test cuối | T+18 | ⬜ | ⬜ | ⬜ | ⬜ |
| **M6** | Kiểm thử tích hợp, số liệu slide, tập demo 3 lần, video dự phòng | T+22 | ⬜ | ⬜ | ⬜ | ⬜ |

**Sau T+18:** không thêm tính năng, không đổi model, chỉ sửa lỗi.

---

## 2. Extension

**Mục tiêu:** đọc tin nhắn đến trên 4 nền tảng, gửi **mọi tin** lên server, hiển thị đúng mức server trả về. Không chứa logic nhận diện (ADR 004).

### 2.1. P0 — luồng chính (hạn T+5)
| Mã | Việc | Ưu tiên | Phụ thuộc | Hạn | Tiến độ | Tiêu chí xong | Ghi chú |
|---|---|---|---|---|---|---|---|
| EXT-01 | Khởi tạo WXT + TS + React + Tailwind | P0 | — | — | ✅ | `npm test`, `npm run compile`, `npm run build` đều đạt | Đã kiểm tra: build MV3 khoảng 176 KB |
| EXT-02 | `lib/types.ts` khớp `document.md` mục 7 | P0 | — | T+1 | 🟡 | Kiểu dữ liệu khớp API v2.0 | Còn `client.mode`, `prefilter_score` của bản cũ → sửa trong EXT-06 |
| EXT-03 | Observer + chọn adapter + xử lý SPA đổi cuộc trò chuyện | P0 | — | T+2 | 🟡 | Đổi cuộc trò chuyện không chèn trùng badge; tin mới đến được bắt | Đã chạy được trên trang Telegram giả lập |
| EXT-04 | Adapter **Discord**: soi DOM thật, fixture, test | P0 | — | T+3 | 🟡 | Fixture ẩn danh trong `tests/fixtures/discord.html`; test parse đạt; **không gửi tin của mình** | ⚠️ Selector tên tài khoản (`selfName`) chưa kiểm tra. Nếu sai, cả tin của người dùng cũng bị gửi |
| EXT-05 | Adapter **Telegram** Web K và Web A: soi DOM thật, fixture, test | P0 | — | T+3 | 🟡 | Fixture cho cả `/k/` và `/a/`; phân biệt đúng tin đến/đi | Đã có test với fixture tự viết, chưa có fixture lấy từ trang thật |
| EXT-06 | **Chuyển sang ADR 004**: xoá `content/prefilter/`, gửi mọi tin đến, bỏ `mode` trong cài đặt | P0 | — | T+5 | ⬜ | Không còn logic nhận diện ở client; test đạt | Code mẫu đã kiểm thử: `codebase.md` mục 4 (`pipeline.ts`, `settings.ts`, `constants.ts`, `types.ts`) |
| EXT-07 | Chỉ lấy `href` của thẻ `<a>` + giải mã link bọc của Facebook | P0 | EXT-06 | T+5 | 🟡 | Không còn regex tìm link trong văn bản | Hiện còn regex cũ (lỗi cắt `vietcombаnk.com` thành `nk.com`) → sửa theo `codebase.md` `links.ts` |
| EXT-08 | Service worker: gọi API, timeout, thử lại, cache, **hàng đợi 3 request**, kiểm tra `sender.id` | P0 | — | T+5 | 🟡 | Server tắt → badge xám, trang không lỗi | Hàng đợi và `sender.id` có trong code mẫu `background.ts` |
| EXT-09 | Badge + popover (Shadow DOM **`closed`**, chỉ `textContent`) | P0 | — | T+4 | 🟡 | Hiển thị đúng 3 mức; không vỡ bố cục trang chat | Đang dùng `open` → đổi sang `closed` |

### 2.2. P1 — mở rộng (hạn T+16)
| Mã | Việc | Ưu tiên | Phụ thuộc | Hạn | Tiến độ | Tiêu chí xong | Ghi chú |
|---|---|---|---|---|---|---|---|
| EXT-10 | Chặn click link nguy hiểm | P1 | EXT-09 | T+8 | 🟡 | Bấm link bị gắn cờ → hiện hộp xác nhận | Đang dùng `confirm()`; P2: hộp thoại tự vẽ |
| EXT-11 | Lấy ảnh trong tin → base64 | P1 | BE-10 | T+12 | 🟡 | Ảnh chụp tin lừa đảo được server OCR | Ảnh khác nguồn có thể bị chặn (canvas "tainted"). **Test chung với phần Server (BE-10)** |
| EXT-12 | Adapter **Zalo** | P1 | EXT-06 | T+14 | 🟡 | Fixture thật + test; phân biệt tin đến/đi | ⚠️ Toàn bộ selector là **giả định** |
| EXT-13 | Adapter **Messenger** | P1 | EXT-06 | T+16 | 🟡 | Fixture thật + test | DOM kém ổn định nhất. Cắt nếu tới T+15 chưa xong |
| EXT-14 | Popup + Options + màn hình đồng ý (nội dung theo ADR 004) + kiểm tra địa chỉ máy chủ `https://` | P1 | EXT-06 | T+14 | 🟡 | Màn đồng ý nói rõ mọi tin được gửi; từ chối `http://` trừ localhost | Nội dung mới có trong code mẫu `options/App.tsx` |
| EXT-15 | Nút "Báo sai" | P1 | BE-12 | T+14 | 🟡 | Bấm → server nhận `/v1/feedback` (204) | |

### 2.3. Kiểm thử & demo
| Mã | Việc | Ưu tiên | Phụ thuộc | Hạn | Tiến độ | Tiêu chí xong | Ghi chú |
|---|---|---|---|---|---|---|---|
| EXT-16 | Checklist kiểm thử thủ công trên từng nền tảng (`document.md` mục 12.1) | P0 | EXT-04, 05 | T+18 | ⬜ | Đủ các ca: văn bản, link, ảnh, tin của mình, đổi cuộc trò chuyện, cuộn tin cũ, server tắt | Ghi kết quả vào mục Ghi chú |
| EXT-17 | Gửi các tin lách bộ lọc (ký tự vô hình, Cyrillic, link `[.]`) trên trang thật | P0 | EXT-06, BE-13, BE-14 | T+18 | ⬜ | Cả 3 tin đều bị gắn badge | Điểm nhấn kỹ thuật khi demo (`demo/scenarios.md`) |
| EXT-18 | Build bản demo `npm run zip`, tài khoản thử trên 4 nền tảng, video dự phòng | P0 | M5 | T+21 | ⬜ | Có file zip, video quay đủ kịch bản | |

---

## 3. Server

**Mục tiêu:** nơi quyết định duy nhất. Chuẩn hoá chống lách → trích link → luật + model + kiểm tra link + OCR/QR → mức rủi ro.

### 3.1. P0 — lõi (hạn T+8)
| Mã | Việc | Ưu tiên | Phụ thuộc | Hạn | Tiến độ | Tiêu chí xong | Ghi chú |
|---|---|---|---|---|---|---|---|
| BE-01 | Khung FastAPI, config, `/health`, schemas, chế độ `rules-only` khi chưa có model | P0 | — | — | ✅ | Test đạt; chưa có model vẫn trả 200 | Đã merge (`40fa415`) |
| BE-02 | `preprocess.py` dùng chung với training | P0 | — | — | ✅ | Nhóm model import, không copy | Nhóm model đã có lớp bọc `training/scripts/preprocess.py` gọi bản của server. Đúng nguyên tắc |
| BE-04 | `rules.py` | P0 | — | — | ✅ | `test_rules.py` + `test_rules_only.py` đạt | 10 tin demo đúng ở chế độ `rules-only` |
| BE-06 | `fusion.py` + lý do + lời khuyên | P0 | — | — | ✅ | `test_fusion.py` đạt | Trọng số phải tinh chỉnh lại trên val (BE-17) |
| BE-12 | `/v1/feedback` | P1 | — | — | ✅ | Trả 204, ghi JSONL | |
| BE-13 | **Chống lách**: `normalize_text` trong `preprocess.py`, `test_evasion.py`, `PREPROCESS_VERSION = "2"` | P0 | — | T+5 | ⬜ | Mọi ca trong `test_evasion.py` đạt | Code mẫu đã kiểm thử: `codebase.md` mục 5 `preprocess.py`. **Báo phần Model ngay khi merge** để train lại |
| BE-14 | `link_extract.py`: trích link từ văn bản (tên miền Unicode, `abc[.]xyz`…) | P0 | — | T+5 | ⬜ | `test_link_extract.py` đạt | Code mẫu đã kiểm thử: `codebase.md` mục 5 |
| BE-05 | `url_checker.py`: danh sách đen thật, tên miền nhái, TLD, punycode, IP, APK | P0 | — | T+6 | 🟡 | `test_url_checker.py` đạt; danh sách đen có dữ liệu thật | `blacklist_domains.txt` mới có 2 tên miền ví dụ. Cần nguồn thật (chongluadao.vn, PhishTank). Kiểm tra lại `brand_domains.json` |
| BE-03 | Nạp `baseline.joblib` từ nhóm model | P0 | ML-08 | T+8 | ⛔ | `/health` báo `model_loaded: true`; `test_golden.py` chạy và đạt ≥ 90% | Chờ phần Model giao baseline (thử ở T+3, chính thức ở T+8) |
| BE-07 | Dockerfile + deploy HTTPS (Hugging Face Spaces hoặc Render) | P0 | — | T+8 | 🟡 | URL public, `/health` OK, extension gọi được | Dockerfile có sẵn, chưa deploy. Thêm domain thật vào `host_permissions` của extension |

### 3.2. P1 — mở rộng (hạn T+16)
| Mã | Việc | Ưu tiên | Phụ thuộc | Hạn | Tiến độ | Tiêu chí xong | Ghi chú |
|---|---|---|---|---|---|---|---|
| BE-15 | Cache theo hash ở server (TTL 10 phút) + rate limit 300/phút | P1 | BE-13 | T+8 | ⬜ | Tin lặp lại không bị phân tích lại; cache không chứa `ocr_text` | Cần vì client gửi mọi tin. Code mẫu trong `codebase.md` `pipeline.py` |
| BE-10 | OCR + QR | P1 | BE-07 | T+12 | 🟡 | Ảnh chụp tin lừa đảo → có `ocr_text`; ảnh QR → link được kiểm tra | Dùng **CRAFT + VietOCR** (`document/ocr.md`). Tải trọng số: `python scripts/download_vietocr.py`. Còn lại: đo trên gói deploy, trích link từ chữ OCR (BE-14) |
| BE-08 | Nạp ONNX từ Hugging Face Hub | P1 | ML-16 | T+14 | 🟡 | Xác suất trên server khớp notebook Kaggle | Kiểm tra key trong `preprocess_config.json`: server đọc `segment`, script mới của nhóm model ghi `preprocess_version` → thống nhất tên key |
| BE-09 | Safe Browsing, WHOIS, mở link rút gọn an toàn | P1 | BE-07 | T+12 | 🟡 | Có `GSB_API_KEY`; link rút gọn mở được; chặn IP nội bộ | WHOIS hay lỗi với `.vn`, coi là tín hiệu phụ |
| BE-11 | API key, CORS chỉ cho extension, log không chứa nội dung | P1 | BE-07 | T+14 | 🟡 | Rà theo checklist bảo mật `agent/hackathon_skills.md` Giai đoạn 8 | Đặt `CORS_ALLOW_ORIGINS=chrome-extension://<ID>` khi deploy |

### 3.3. Tích hợp & khoá
| Mã | Việc | Ưu tiên | Phụ thuộc | Hạn | Tiến độ | Tiêu chí xong | Ghi chú |
|---|---|---|---|---|---|---|---|
| BE-16 | Bổ sung `golden.jsonl` lên ≥ 50 ca (lấy từ val, không lấy từ test) | P1 | ML-11 | T+10 | ⬜ | ≥ 50 ca, có hard negative và ca lách | Hiện mới 4 ca |
| BE-17 | Tinh chỉnh trọng số và ngưỡng fusion trên val | P0 | ML-12 | T+10 | ⬜ | Ghi số đã chọn vào `MODEL_CARD.md` và `fusion.py` | Theo kế hoạch nhóm model: 8:00–10:00 |
| BE-18 | Khoá server, chạy toàn bộ test + `demo/send_samples.py` | P0 | M5 | T+18 | ⬜ | Toàn bộ test đạt; 10 tin demo đúng | Sau mốc này chỉ sửa lỗi |

---

## 4. Kaggle / Model

**Mục tiêu:** khoảng 900 tin thật + tối đa 400 synthetic; baseline TF-IDF; viSoBERT nếu đạt điều kiện ở T+13. Lịch chi tiết theo giờ: [ke-hoach-ml-2-nguoi.md](ke-hoach-ml-2-nguoi.md).

### 4.1. Chuẩn bị & dữ liệu (hạn T+8)
| Mã | Việc | Ưu tiên | Phụ thuộc | Hạn | Tiến độ | Tiêu chí xong | Ghi chú |
|---|---|---|---|---|---|---|---|
| ML-01 | Chốt quy tắc gán nhãn, cột CSV | P0 | — | T+0.5 | ✅ | `LABELING_GUIDE.md`, `template.csv` | |
| ML-02 | Kiểm tra Kaggle bật được GPU và Internet | P0 | — | T+0.5 | ⬜ | Notebook chạy được `nvidia-smi` và `git clone` | Điền kết quả |
| ML-03 | Script pipeline: `clean`, `split`, `train_baseline`, `train_visobert`, `evaluate`, `export_onnx`, `import_sms`, `dry_run` | P0 | BE-02 | T+2 | ✅ | Script chạy được, dùng `preprocess` của server | Đã đẩy lên (`24d507e`) |
| ML-04 | Nhập dataset SMS thật (CC BY 4.0) + gán lại nhãn | P0 | ML-03 | T+6 | 🔄 | Dữ liệu trong `training/data/raw/`, có `source` và `category` | Đã gán nhãn nháp 694 tin, 103 tin còn cờ cần xem. License CC BY 4.0, chưa ghi vào `MODEL_CARD.md` |
| ML-05 | Thu thập scam (mục tiêu 400, tối thiểu 250) | P0 | ML-01 | T+7 | 🔄 | Đủ chỉ tiêu theo từng loại (bảng mục 4 kế hoạch ML) | Đã có 104 tin từ web + 665 tin từ dataset SMS. Khoảng 380 tin nghi máy sinh, chỉ dùng cho train · **Điểm kiểm tra T+2**: cần khoảng 100 scam, dưới 60 thì chuyển sang mức tối thiểu |
| ML-06 | Thu thập normal + hard negative (mục tiêu 500, tối thiểu 350) | P0 | ML-01 | T+6 | 🔄 | Hard negative ≥ 20% số tin normal | Đã có khoảng 1.900 tin thường, 1.372 hard negative. **Thiếu chat đời thường thật**, cần thêm 200–300 tin · Không cắt nhóm hard negative |
| ML-07 | Gán nhãn chéo 100 mẫu chung, xử lý bất đồng | P0 | ML-05, 06 | T+7 | ⬜ | Cohen's kappa ≥ 0.8 | |
| ML-08 | Baseline thử giao server | P0 | ML-03 | T+3 | ⬜ | `baseline.joblib` giao cho Server, server nạp được | Chưa cần chính xác, chỉ để Server test BE-03 |
| ML-09 | Lọc trùng, gán `group_id` | P0 | ML-05, 06 | T+7 | 🔄 | Tin gần giống nhau chung `group_id` | Đã chạy `clean.py` trên dữ liệu bản 1: 2.819 tin, 2.362 nhóm |
| ML-10 | Kiểm tra ẩn danh toàn bộ dữ liệu | P0 | ML-09 | T+8 | 🔄 | Không còn tên thật, số điện thoại, số tài khoản thật | Đã quét và che bản 1, vẫn cần người đọc lại · Không đưa dữ liệu thô lên GitHub |
| ML-11 | Chia tập, **khoá tập test** | P0 | ML-10 | T+8 | 🔄 | `train/val/test.csv`; test chỉ có dữ liệu thật | Đã chia bản 1: train 2.176 / val 320 / test 323. Chưa khoá vì còn thêm chat thật · Test chỉ chạy **một lần** ở T+18 |

### 4.2. Huấn luyện (hạn T+13)
| Mã | Việc | Ưu tiên | Phụ thuộc | Hạn | Tiến độ | Tiêu chí xong | Ghi chú |
|---|---|---|---|---|---|---|---|
| ML-12 | Baseline chính thức + số đo trên val | P0 | ML-11 | T+8 | ⬜ | F1, Precision, Recall trên val; giao `baseline.joblib` cho Server | |
| ML-13 | **Train lại trên `PREPROCESS_VERSION = "2"`** (sau khi Server merge BE-13) | P0 | BE-13 | T+9 | ⬜ | `preprocess_version.txt` = 2 | ⚠️ Model train trên bản 1 sẽ lệch với server mới |
| ML-14 | Sinh + duyệt synthetic từ tập train | P1 | ML-11 | T+10 | ⬜ | ≤ 40% tập train, có người duyệt | Cắt còn 150 hoặc bỏ nếu trễ |
| ML-15 | Fine-tune viSoBERT, so với baseline | P1 | ML-12 | T+13 | ⬜ | Có số đo trên val | Bỏ hẳn nếu T+11 chưa train xong lần đầu |
| ML-16 | Xuất ONNX INT8, kiểm tra lệch < 0.02, đẩy Hugging Face Hub | P1 | ML-15 | T+13 | ⬜ | Repo HF có `model.int8.onnx`, tokenizer, `labels.json`, `preprocess_config.json`, `model_version.txt` | Thống nhất key trong `preprocess_config.json` với phần Server (xem BE-08) |
| ML-17 | **Quyết định dùng viSoBERT hay baseline** | P0 | ML-15, 16 | T+13 | ⬜ | Chỉ chọn viSoBERT khi đủ 3 điều kiện (kế hoạch ML mục 3) | Ghi quyết định vào cột Ghi chú |

### 4.3. Đánh giá & khoá (hạn T+18)
| Mã | Việc | Ưu tiên | Phụ thuộc | Hạn | Tiến độ | Tiêu chí xong | Ghi chú |
|---|---|---|---|---|---|---|---|
| ML-18 | Phân tích lỗi trên val, thêm tối đa 100 mẫu train | P1 | ML-17 | T+17 | ⬜ | Danh sách lỗi điển hình trong `MODEL_CARD.md` | |
| ML-19 | Rà lại Phụ lục A trên server | P0 | BE-03 | T+18 | ⬜ | 10 tin demo cho kết quả mong đợi | Dùng `demo/send_samples.py` |
| ML-20 | Train lại tối đa 1 lần, **khoá model**, chạy test | P0 | ML-18 | T+18 | ⬜ | `metrics.json` trên test | Sau T+18 không đổi model |
| ML-21 | `MODEL_CARD.md` + số liệu cho slide | P0 | ML-20 | T+20 | ⬜ | Có F1/Precision/Recall, cỡ tập test, khoảng tin cậy | Ghi trung thực số đo được |

---

## 5. Điểm phụ thuộc giữa các phần

| # | Từ → Đến | Nội dung bàn giao | Hạn | Trạng thái | Ghi chú |
|---|---|---|---|---|---|
| D1 | Server → Extension | Server chạy được ở máy (`localhost:8000`), chế độ `rules-only` | — | ✅ | Extension test được mà không cần model |
| D2 | Server → Model | Chốt `preprocess.py` | — | ✅ (bản 1) | Bản 2 đến ở D5 |
| D3 | Model → Server | Baseline thử `baseline.joblib` | T+3 | ⬜ | |
| D4 | Server + Extension | Áp code ADR 004 vào repo (server trước, client sau) | T+5 | ⬜ | Code mẫu đã kiểm thử trong `codebase.md` |
| D5 | Server → Model | `PREPROCESS_VERSION = "2"` đã merge | T+5 | ⬜ | Model train lại (ML-13) |
| D6 | Server → Extension | URL server đã deploy (HTTPS) | T+8 | ⬜ | Extension thêm vào `host_permissions` và `serverUrl` mặc định |
| D7 | Model → Server | Baseline chính thức + số đo val | T+8 | ⬜ | |
| D8 | Server + Model | Tinh chỉnh ngưỡng fusion trên val | T+10 | ⬜ | |
| D9 | Server + Extension | Test chung phần ảnh (EXT-11 với BE-10) | T+12 | ⬜ | |
| D10 | Model → Server | Model ONNX trên Hugging Face Hub (nếu chọn viSoBERT) | T+13 | ⬜ | |
| D11 | Extension → Model | Tin bị nhầm khi test (báo nhầm, bỏ sót) | Liên tục | ⬜ | Ghi vào `training/data/raw/feedback_<ngày>.csv` |
| D12 | Cả nhóm | Khoá tính năng + model | T+18 | ⬜ | |

---

## 6. Rủi ro đang theo dõi

| Rủi ro | Mức | Ảnh hưởng tới | Cách xử lý | Trạng thái |
|---|---|---|---|---|
| Code trong repo chưa chuyển sang ADR 004 (client còn bộ lọc từ khoá, server chưa chống lách) | Cao | Extension, Server | Áp code mẫu đã kiểm thử ở `codebase.md` (D4) trước T+5 | Mở |
| Model train trên `PREPROCESS_VERSION` 1 rồi phải train lại | Trung bình | Model | Merge BE-13 sớm; baseline train lại chỉ mất vài phút | Mở |
| Selector DOM sai (Discord tự nhận tên mình, Zalo, Messenger) | Cao | Extension | Soi DOM thật sớm; demo bằng Discord + Telegram nếu Zalo/Messenger không kịp | Mở |
| OCR (CRAFT + VietOCR) vượt RAM hoặc chậm trên gói deploy miễn phí | Trung bình | Server | Riêng OCR cần khoảng 1,5 GB; đo trên gói deploy, giảm `OCR_CANVAS_SIZE` xuống 720 hoặc demo bằng máy local | Mở |
| Thiếu dữ liệu, F1 thấp | Cao | Model | Mức tối thiểu 250 scam + 350 normal; báo đúng số đo | Mở |
| Server quá tải vì client gửi mọi tin | Thấp (demo) | Server | Cache 2 phía, hàng đợi 3 request, rate limit 300/phút | Mở |
| Server gói miễn phí "ngủ" lúc demo | Trung bình | Demo | Gọi `/health` trước demo; server local dự phòng | Mở |

---

## 7. Nhật ký cập nhật

| Thời điểm | Thay đổi |
|---|---|
| 12/12/2026 11:45 | Tạo kế hoạch. Tình trạng ghi theo repo lúc này: nhánh `develop` tại `5e7a92b` (đã merge tài liệu ADR 004 và script ML `24d507e`; code chưa chuyển sang ADR 004; `training/data/processed/` trống; `server/models/` trống; `extension/tests/fixtures/` trống) |
| 12/12/2026 13:29 | Cập nhật phần dữ liệu (ML-04 đến ML-11). `.gitignore` chặn thêm mọi CSV/JSONL trong `training/data/`, trừ `template.csv` |
