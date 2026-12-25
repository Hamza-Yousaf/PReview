FROM python:3.12

WORKDIR /app

RUN pip install uv

COPY pyproject.toml uv.lock ./
RUN uv sync

COPY . .

CMD uv run alembic upgrade head && uv run fastapi dev --host 0.0.0.0
