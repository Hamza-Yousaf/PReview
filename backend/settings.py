import os


def get_setting(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        raise RuntimeError(f"{name} is missing. Add it to the .env file.")
    return value


GITHUB_CLIENT_ID = get_setting("GITHUB_CLIENT_ID")
GITHUB_CLIENT_SECRET = get_setting("GITHUB_CLIENT_SECRET")
