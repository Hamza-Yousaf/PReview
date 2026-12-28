# PReview

PReview is a local web application that analyzes GitHub pull requests before they are merged. It reports potential bugs, security vulnerabilities, vulnerable dependencies, and overly complex code.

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
3. Set the Redirect URI to `http://localhost:8000/auth/callback`, and keep **Expire user authorization tokens** selected.
4. Under **Post installation**, set the Setup URL to `http://localhost:5173` and select **Redirect on update**. This brings you back to PReview after choosing repositories.
5. Under **Webhook**, clear **Active**.
6. Under **Repository permissions**, set **Contents** and **Pull requests** to **Read-only**. GitHub sets **Metadata** to read-only itself.
7. Create the app, then go to **Credentials and Generate a new client secret**.
8. Copy `.env.example` to a new file named `.env`, and fill in the app slug, client ID and client secret. The slug is the last part of the app's public link, `https://github.com/apps/<slug>`.
9. Run this command twice to generate two keys. Use one for `ENCRYPTION_KEY` and the other for `SESSION_SECRET`.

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

The API and the worker write each log line as JSON, with the ID of the analysis it belongs to. To follow one analysis, search for its ID:

```sh
docker compose logs backend worker | grep '"analysis_id": 12,'
```

The ID is in the address of a past analysis. Errors shown in PReview are short, and their full details are in the logs. GitHub tokens and code are left out.

Stop the app with `Ctrl+C`, then remove the containers with `docker compose down`.
