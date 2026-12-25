# PReview

PReview is a local web application that analyzes GitHub pull requests before they are merged. It reports potential bugs, security vulnerabilities, vulnerable dependencies, and overly complex code.

## Setup

Install [Docker Desktop](https://docs.docker.com/get-started/get-docker/), or Docker Engine with the Compose plugin, then run:

```sh
git clone https://github.com/Hamza-Yousaf/PReview.git
cd PReview
docker compose up --build
```

- Frontend: http://localhost:5173
- API: http://localhost:8000/health
- API docs: http://localhost:8000/docs

Code changes reload automatically. After changing dependencies, rebuild with fresh dependency volumes:

```sh
docker compose up --build --renew-anon-volumes
```

Stop the app with `Ctrl+C`, then remove the containers with `docker compose down`.
