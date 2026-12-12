# Phát hiện ảnh AI sinh: CLIP + Linear Probe

> Tóm tắt kiến thức cho project ~18 tiếng. **Tiêu chí chính:** CLIP + linear probe. **Tiêu chí phụ:** EXIF, Content Credentials (C2PA), phân tích Fourier.

---

## 1. Bài toán

Cho một tấm ảnh, dự đoán đây là **ảnh thật (real)** hay **ảnh do AI tạo (fake)**. Đây là bài toán **phân loại nhị phân**.

Khó khăn lớn nhất là **generalization**: detector train trên ảnh của generator này, gặp generator mới thì dễ tụt mạnh. Cách tiếp cận bên dưới được chọn vì nó giảm bớt vấn đề này.

---

## 2. Tiêu chí chính: CLIP + Linear Probe

### 2.1. CLIP là gì?

- **CLIP** (Contrastive Language-Image Pretraining, OpenAI 2021) là mô hình pretrain trên khoảng **400 triệu cặp (ảnh, caption)**.
- Có **hai encoder**: một cho ảnh (ViT hoặc ResNet), một cho văn bản. Cả hai chiếu vào **một không gian embedding chung**.
- Học bằng **contrastive learning**: kéo embedding của ảnh và caption đúng cặp lại gần nhau, đẩy các cặp sai ra xa.
- Trong project này **chỉ dùng image encoder**, bỏ qua phần text.

### 2.2. So sánh với BERT

| | BERT | CLIP |
|---|---|---|
| Dữ liệu | Văn bản thuần | Cặp ảnh-caption |
| Cách học | Masked language modeling (đoán từ bị che) | Contrastive learning |
| Kiến trúc | 1 encoder văn bản | 2 encoder (ảnh + văn bản) |
| Dùng lại | Lấy vector `[CLS]` + lớp Linear | Lấy embedding ảnh + lớp Linear |

Ý tưởng chung: **pretrain khổng lồ, rồi tái sử dụng feature** cho task khác.

### 2.3. Linear probe là gì?

- **Đóng băng (freeze)** toàn bộ CLIP, chỉ dùng nó để **trích feature** (vector embedding) của ảnh.
- Train thêm **một lớp phân loại tuyến tính** (logistic regression hoặc `nn.Linear`) lên trên vector đó.
- Chỉ có vài trăm đến vài nghìn tham số cần train, nên **nhanh, nhẹ, ít overfit**.

### 2.4. Vì sao hợp với bài toán này?

- CLIP đã thấy rất nhiều loại ảnh nên feature của nó **giàu thông tin**, bao gồm cả những dấu hiệu tinh tế phân biệt ảnh thật và ảnh AI.
- Bài báo **UnivFD** (Ojha et al., 2023) cho thấy linear probe trên CLIP **generalize sang generator lạ tốt hơn** so với train CNN từ đầu.
- Không cần GPU mạnh, chạy được trên **Colab free**.

### 2.5. Pipeline

```
Ảnh  ->  Tiền xử lý (resize/crop/normalize của CLIP)
     ->  CLIP image encoder (đóng băng)
     ->  Vector embedding (vd. 512 hoặc 768 chiều)
     ->  Logistic Regression / Linear
     ->  Real hoặc Fake
```

### 2.6. Skeleton code (PyTorch + HuggingFace)

```python
import torch, numpy as np
from PIL import Image
from transformers import CLIPModel, CLIPProcessor
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, roc_auc_score

device = "cuda" if torch.cuda.is_available() else "cpu"
name = "openai/clip-vit-base-patch32"   # có thể thử clip-vit-large-patch14 (như UnivFD)
model = CLIPModel.from_pretrained(name).to(device).eval()
proc = CLIPProcessor.from_pretrained(name)

@torch.no_grad()
def extract(paths, bs=64):
    feats = []
    for i in range(0, len(paths), bs):
        imgs = [Image.open(p).convert("RGB") for p in paths[i:i+bs]]
        x = proc(images=imgs, return_tensors="pt").to(device)
        f = model.get_image_features(**x)
        f = f / f.norm(dim=-1, keepdim=True)   # chuẩn hóa L2
        feats.append(f.cpu().numpy())
    return np.concatenate(feats)

# X_train, y_train, X_test, y_test: label 0 = real, 1 = fake
Xtr, Xte = extract(train_paths), extract(test_paths)
clf = LogisticRegression(max_iter=2000)
clf.fit(Xtr, y_train)

pred = clf.predict(Xte)
prob = clf.predict_proba(Xte)[:, 1]
print("Acc:", accuracy_score(y_test, pred))
print("AUC:", roc_auc_score(y_test, prob))
```

**Mẹo:** lưu feature ra file (`np.save`) lên Drive để không phải trích lại nếu Colab bị ngắt.

### 2.7. Cách đánh giá

- **Accuracy, AUC** trên tập test cùng generator với lúc train.
- **Cross-generator test:** train trên generator A, test trên generator B. Đây là phần cho thấy giá trị thật của CLIP so với CNN.
- **Test độ bền (robustness):** nén JPEG nhiều mức, resize, blur, rồi đo lại.
- **Baseline so sánh:** fine-tune ResNet18/50 trên cùng dữ liệu.

### 2.8. Dataset gợi ý

- **CIFAKE:** nhỏ, dễ tải, hợp để chạy nhanh.
- **GenImage:** nhiều generator, dùng một subset vài nghìn ảnh mỗi lớp để test chéo.
- **ArtiFact:** thêm lựa chọn đa dạng nguồn.

---

## 3. Tiêu chí phụ (làm thêm, tín hiệu bổ trợ)

Hai mục này **không dùng làm detector chính**, chủ yếu để minh họa và làm báo cáo phong phú hơn.

### 3.1. EXIF

- Thông tin phụ nhúng trong file ảnh: máy ảnh, ngày giờ chụp, khẩu độ, ISO, GPS, phần mềm chỉnh sửa...
- **Không có chữ ký, không được bảo vệ**: ai cũng sửa hoặc xóa được, chụp màn hình là mất hết.
- Ảnh AI thường không có EXIF, nhưng ảnh thật bị xóa EXIF cũng không có, nên **chỉ là tín hiệu yếu**.
- Cách làm nhanh: đọc bằng `PIL.Image.getexif()` hoặc thư viện `exifread`, thống kê tỉ lệ ảnh có EXIF ở nhóm real và nhóm fake.

### 3.2. Content Credentials (C2PA)

- Là **metadata có kèm chữ ký số**: ghi lại ảnh được tạo hoặc chỉnh bằng công cụ nào, ai ký.
- Bên tạo ảnh ký bằng **private key**, người xem kiểm tra bằng **public key**.
- Ảnh hoặc thông tin bị sửa sau khi ký thì chữ ký **không khớp**, biết ngay có can thiệp.
- Hạn chế: nếu bị **xóa hẳn** phần credentials thì không còn gì để kiểm tra. Vì vậy: **có chữ ký hợp lệ thì đáng tin, không có thì chưa kết luận được gì**.
- Có thể kiểm tra bằng công cụ `c2patool` hoặc trang Content Credentials Verify.

### 3.3. Phân tích Fourier

- Nhìn ảnh theo **tần số** thay vì theo pixel: tần số thấp là vùng mượt, tần số cao là chi tiết mịn và nhiễu.
- Ảnh AI dùng bước **upsampling** nên thường để lại **chấm sáng hoặc hoa văn lưới lặp** trong phổ tần số, ảnh thật thường không có hoặc không đều như vậy.
- Tham khảo: Frank et al., 2020 (frequency analysis cho deepfake).

```python
import numpy as np
from PIL import Image
import matplotlib.pyplot as plt

def spectrum(path):
    img = np.array(Image.open(path).convert("L").resize((256, 256)), dtype=np.float32)
    f = np.fft.fftshift(np.fft.fft2(img))
    return np.log(np.abs(f) + 1)

# Phổ trung bình của nhiều ảnh để khác biệt hiện rõ
real_avg = np.mean([spectrum(p) for p in real_paths[:300]], axis=0)
fake_avg = np.mean([spectrum(p) for p in fake_paths[:300]], axis=0)

fig, ax = plt.subplots(1, 3, figsize=(12, 4))
ax[0].imshow(real_avg); ax[0].set_title("Real (trung bình)")
ax[1].imshow(fake_avg); ax[1].set_title("Fake (trung bình)")
ax[2].imshow(fake_avg - real_avg); ax[2].set_title("Chênh lệch")
plt.show()
```

---

## 4. Hạn chế cần nêu trong báo cáo

- Gặp generator mới thì detector vẫn có thể tụt, dù CLIP đã đỡ hơn CNN.
- Nén JPEG, resize, screenshot, chụp lại màn hình làm mất hoặc phá dấu vết.
- Có thể bị **adversarial attack**, và **false positive** vẫn đáng kể.
- Kết quả detector chỉ nên coi là **xác suất**, không phải bằng chứng chắc chắn.

---

## 5. Lộ trình gợi ý (~18 giờ)

| Thời gian | Việc |
|---|---|
| 1-2h | Chuẩn bị dữ liệu, chia train/val/test |
| 2-3h | CLIP + logistic regression (làm trước cho chắc) |
| 3-4h | Fine-tune ResNet baseline để so sánh |
| 3-4h | Test độ bền: JPEG, resize, blur, generator lạ |
| 1-2h | Tiêu chí phụ: EXIF/C2PA, phổ Fourier |
| 3-4h | Viết báo cáo, vẽ biểu đồ, rút kết luận |

Nhớ lưu feature và checkpoint ra Drive thường xuyên vì Colab free hay bị ngắt phiên.

---

## 6. Tài liệu tham khảo

- Radford et al., 2021: *Learning Transferable Visual Models From Natural Language Supervision* (CLIP).
- Ojha et al., 2023: *Towards Universal Fake Image Detectors that Generalize Across Generative Models* (UnivFD).
- Wang et al., 2020: *CNN-generated images are surprisingly easy to spot... for now*.
- Frank et al., 2020: *Leveraging Frequency Analysis for Deep Fake Image Recognition*.
