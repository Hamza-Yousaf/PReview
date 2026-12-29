# PReview

PReview is a local web application that analyzes GitHub pull requests before they are merged. It reports potential bugs, security vulnerabilities, vulnerable dependencies, and overly complex code.

It analyzes the code before and after the pull request, so it can tell which problems the pull request introduced and which were already there. Python, JavaScript and TypeScript are supported.

![The analysis of a pull request, with its findings, changed files and history](docs/screenshots/analysis.png)

## Features

- Finds bugs and security problems with [Semgrep](https://github.com/semgrep/semgrep), complex functions with [Lizard](https://github.com/terryyin/lizard), and vulnerable packages with [OSV-Scanner](https://github.com/google/osv-scanner)
- Shows the code and an explanation for each finding, with filters by severity, category, file and group
- Keeps past analyses and compares each one with the previous one
- Charts the findings each pull request introduced
- Only needs read access to your repositories

![The repositories PReview can read](docs/screenshots/repositories.png)

![The pull requests of a repository, with a chart of the findings each one introduced](docs/screenshots/pull-requests.png)

The screenshots use sample data.

## How it works

```mermaid
flowchart LR
    frontend["Frontend (React)"] --> backend["API (FastAPI)"]
    backend --> database[(PostgreSQL)]
    backend -- queues analyses --> redis[(Redis)]
    redis --> worker["Worker (Celery)"]
    worker -- saves findings --> database
    backend --> github[GitHub API]
    worker -- downloads code --> github
    worker --> analyzers["Semgrep, Lizard, OSV-Scanner"]
```

The worker downloads the changed files from before and after the pull request, runs the analyzers on both versions and compares the results. The code is only read, never run, and is deleted after the analysis. OSV-Scanner sends package names and versions to [osv.dev](https://osv.dev), but no code.

## Setup

Install [Docker Desktop](https://docs.docker.com/get-started/get-docker/), or Docker Engine with the Compose plugin, then download PReview:

```sh
git clone https://github.com/Hamza-Yousaf/PReview.git
cd PReview
```

### Register a GitHub App

PReview uses your own GitHub App to read your repositories.

1. Open [New GitHub App](https://github.com/settings/apps/new).
2. Enter any unused name, and `http://localhost:5173` as the homepage URL.
3. Set the Redirect URI (also called Callback URL) to `http://localhost:8000/auth/callback`, and keep **Expire user authorization tokens** selected if the option is there.
4. Under **Post installation**, set the Setup URL to `http://localhost:5173` and select **Redirect on update**. This brings you back to PReview after choosing repositories.
5. Under **Webhook**, clear **Active**.
6. Under **Repository permissions**, set **Contents** and **Pull requests** to **Read-only**. GitHub sets **Metadata** to read-only itself.
7. Create the app, then generate a new client secret on its settings page. Copy it right away, because GitHub only shows it once.
8. Copy `.env.example` to a new file named `.env`, and fill in the app slug, client ID and client secret. The slug is the last part of the app's public link, `https://github.com/apps/<slug>`.
9. Run this command twice to generate two keys. The first run builds the image, which takes a few minutes. Use one for `ENCRYPTION_KEY` and the other for `SESSION_SECRET`.

   ```sh
   docker compose run --rm --no-deps --build backend uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
   ```

### Start the app

```sh
docker compose up --build
```

- Frontend: http://localhost:5173
- API: http://localhost:8000/health
- API docs: http://localhost:8000/docs

Stop the app with `Ctrl+C`, then remove the containers with `docker compose down`. Your data is kept.

### Analyze a pull request

1. Open http://localhost:5173 and log in with GitHub.
2. Click **Choose repositories**, and install your GitHub App on the ones you want to analyze. You can change them later with **Manage on GitHub**.
3. Pick a repository and a pull request, then click **Start analysis**. The findings appear when it is done.

Pull requests that change more than 300 files are not analyzed.

## Development

Code changes reload automatically, except in the worker. Restart it after changing backend code:

```sh
docker compose restart worker
```

After changing dependencies, rebuild with fresh dependency volumes:

```sh
docker compose up --build --renew-anon-volumes
```

After changing `.env`, stop the app and run `docker compose up` again.

### Read the logs

The API and the worker write each log line as JSON, with the ID of the analysis it belongs to. To follow one analysis, search for its ID. In PowerShell, use `Select-String` instead of `grep`:

```sh
docker compose logs backend worker | grep '"analysis_id": 12,'
```

The ID is in the address of a past analysis. Errors shown in PReview are short, and their full details are in the logs. GitHub tokens and code are left out.

More about the project: [glossary](GLOSSARY.md), [roadmap](docs/roadmap.md) and [design decisions](docs/adr).
