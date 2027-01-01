FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && groupadd --system app && useradd --system --gid app --home /app app && mkdir -p /app/private && chown app:app /app/private
COPY app app
COPY migrations migrations
COPY alembic.ini .
USER app
CMD ["sh", "-c", "python -m alembic upgrade head && python -m app.cli.seed_demo && exec python -m uvicorn app.main:app --host 0.0.0.0 --port 8000"]
