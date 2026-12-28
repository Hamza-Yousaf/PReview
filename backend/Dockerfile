FROM python:3.12

WORKDIR /app

RUN pip install uv

# Semgrep's published rules, always from the same commit so results stay the same
RUN git clone https://github.com/semgrep/semgrep-rules /semgrep-rules && git -C /semgrep-rules checkout bcee624f7732fd29d7fea9a3256a4aa9d3a9bbe3

# A single program, copied from its own image
COPY --from=ghcr.io/google/osv-scanner:v2.8.1 /osv-scanner /usr/local/bin/

COPY pyproject.toml uv.lock ./
RUN uv sync

# Combined into one file, which Semgrep reads much faster
COPY build_rules.py ./
RUN uv run python build_rules.py /semgrep-rules /semgrep-rules.json

COPY . .

CMD uv run alembic upgrade head && uv run fastapi dev --host 0.0.0.0
