FROM node:22-bookworm-slim AS frontend-build

WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
ENV VITE_PUBLIC_DEMO=true
RUN npm run build

FROM python:3.12-slim-bookworm AS app

ENV BTDS_HOSTED=true \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    OMP_NUM_THREADS=1 \
    MKL_NUM_THREADS=1 \
    BTDS_SCRATCH_ROOT=/tmp/btds-scratch

WORKDIR /app
COPY backend/requirements.txt /app/backend/requirements.txt
RUN python -m pip install --no-cache-dir -r /app/backend/requirements.txt
RUN python -m pip install --no-cache-dir torch==2.14.1 torchvision==0.29.1 --index-url https://download.pytorch.org/whl/cpu
COPY backend/ /app/backend/
COPY --from=frontend-build /src/frontend/dist/ /app/frontend/dist/
COPY assets/models/classifier/model.json assets/models/classifier/model.pt /app/assets/models/classifier/
COPY assets/models/segmenter/model.json assets/models/segmenter/model.pt /app/assets/models/segmenter/

RUN mkdir -p /app/data/cache && chown -R 10001:10001 /app/data
USER 10001:10001
CMD ["sh", "-c", "exec uvicorn backend.app.main:app --host 0.0.0.0 --port ${PORT:-10000}"]
