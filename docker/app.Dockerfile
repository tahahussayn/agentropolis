# Agentropolis app image: bots (orchestrator) + indexer/API + the built Live Window.
FROM node:22.16-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

FROM python:3.12-slim AS app
COPY --from=ghcr.io/astral-sh/uv:0.5.11 /uv /bin/uv
ENV UV_PROJECT_ENVIRONMENT=/opt/venv UV_COMPILE_BYTECODE=1 UV_PYTHON_DOWNLOADS=never \
    AGENTROPOLIS_ROOT=/app PYTHONUNBUFFERED=1
WORKDIR /app/city
COPY city/pyproject.toml city/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY city/ ./
COPY shared/ /app/shared/
COPY sim/ /app/sim/
COPY llm-cache/ /app/llm-cache/
COPY --from=web /web/dist /app/web/dist
ENV PATH=/opt/venv/bin:$PATH PYTHONPATH=/app/city
EXPOSE 8000
CMD ["uvicorn", "agentropolis.api:app", "--host", "0.0.0.0", "--port", "8000"]
