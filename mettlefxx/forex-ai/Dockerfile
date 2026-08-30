# Mettlefx — single-container deployment
# Builds the Next.js frontend to static files, then serves them from FastAPI.

# ---------- stage 1: build the frontend ----------
FROM node:20-alpine AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ---------- stage 2: python runtime ----------
FROM python:3.12-slim AS runtime
WORKDIR /app

# keep the image small; install only what's needed
COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ ./
COPY --from=frontend /build/out ./static

ENV STATIC_DIR=/app/static \
    PYTHONUNBUFFERED=1

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
