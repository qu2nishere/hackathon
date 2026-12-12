FROM python:3.11-slim

ARG WITH_OCR=false
RUN apt-get update \
 && apt-get install -y --no-install-recommends libzbar0 libgl1 libglib2.0-0 libgomp1 \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt requirements-ocr.txt ./
# Trọng số CRAFT được tải sẵn lúc build vào EASYOCR_MODULE_PATH, appuser đọc được
ENV EASYOCR_MODULE_PATH=/app/.easyocr
RUN pip install --no-cache-dir -r requirements.txt \
 && if [ "$WITH_OCR" = "true" ]; then \
      pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu \
      && pip install --no-cache-dir -r requirements-ocr.txt \
      && pip install --no-cache-dir --no-deps vietocr==0.3.13 \
      && python -c "import easyocr; easyocr.Reader(['vi'], gpu=False, recognizer=False)"; \
    fi

COPY app ./app
COPY scripts ./scripts
# Model văn bản: dùng file đã tải sẵn vào server/models/ (scripts/pull_model.py), hoặc tải lúc build:
#   docker build --build-arg HF_MODEL_REPO=morex3/scamshield-vi-model --build-arg HF_MODEL_REVISION=v3 ...
COPY models ./models
ARG HF_MODEL_REPO=""
ARG HF_MODEL_REVISION=""
RUN if [ -n "$HF_MODEL_REPO" ]; then \
      python scripts/pull_model.py --repo "$HF_MODEL_REPO" --revision "$HF_MODEL_REVISION" --no-check; \
    fi
# Tải trọng số VietOCR lúc build; server không gọi vocr.vn khi chạy
RUN if [ "$WITH_OCR" = "true" ]; then python scripts/download_vietocr.py --out models/vietocr; fi
RUN mkdir -p models feedback && useradd -m -u 1000 appuser && chown -R appuser /app
USER appuser

ENV PORT=7860
EXPOSE 7860
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT}"]
