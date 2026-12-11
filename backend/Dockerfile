FROM python:3.12-slim

WORKDIR /app

# Install Tesseract OCR binary (English + Hindi language data) and minimal system libs
RUN apt-get update && apt-get install -y --no-install-recommends \
    tesseract-ocr \
    tesseract-ocr-eng \
    tesseract-ocr-hin \
    libglib2.0-0 \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt /app/backend/requirements.txt
RUN pip install --no-cache-dir --prefer-binary -r /app/backend/requirements.txt

COPY backend /app/backend
COPY scripts /app/scripts
COPY eval /app/eval

ENV PYTHONUNBUFFERED=1 \
    MALLOC_ARENA_MAX=2 \
    OMP_NUM_THREADS=1 \
    FASTEMBED_CACHE_PATH=/app/.cache/fastembed

# Pre-seed/index sample docs and cache fastembed ONNX weights at build time so runtime stays under 512 MB
RUN python scripts/seed_and_index.py

EXPOSE 8000

CMD ["sh", "-c", "python scripts/generate_sample_docs.py && uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port 8000 --workers 1"]
