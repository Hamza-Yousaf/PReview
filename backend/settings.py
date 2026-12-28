import os


def get_setting(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        raise RuntimeError(f"{name} is missing. Add it to the .env file.")
    return value


FRONTEND_URL = "http://localhost:5173"

GITHUB_APP_SLUG = get_setting("GITHUB_APP_SLUG")
GITHUB_CLIENT_ID = get_setting("GITHUB_CLIENT_ID")
GITHUB_CLIENT_SECRET = get_setting("GITHUB_CLIENT_SECRET")
ENCRYPTION_KEY = get_setting("ENCRYPTION_KEY")
SESSION_SECRET = get_setting("SESSION_SECRET")

# A function gets the first severity whose limit its complexity is above
COMPLEXITY_LIMITS = {"High": 25, "Medium": 15, "Low": 10}

# Larger pull requests are not analyzed
MAX_CHANGED_FILES = 300
# In seconds, for both versions of the code together
ANALYZER_TIMEOUT = 300
