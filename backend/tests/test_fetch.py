import logging
from io import BytesIO
from zipfile import ZipFile

import httpx

from fetch import download_code, get_changed_files, get_commits

API = "https://api.github.com/repos/octocat/hello"


def make_zip(files):
    data = BytesIO()
    with ZipFile(data, "w") as archive:
        for name, text in files.items():
            archive.writestr(name, text)
    return data.getvalue()


def fake_download(monkeypatch, files):
    monkeypatch.setattr(
        "github.httpx.get",
        lambda url, **kwargs: httpx.Response(200, content=make_zip(files)),
    )


def test_get_commits_from_fork(monkeypatch):
    responses = {
        f"{API}/pulls/1": {
            "base": {"sha": "base", "repo": {"full_name": "octocat/hello"}},
            "head": {"sha": "head", "repo": {"full_name": "someone/hello"}},
            "changed_files": 1,
        },
        # The original repo is used even though the code is in a fork
        f"{API}/compare/base...head": {"merge_base_commit": {"sha": "split"}},
    }
    monkeypatch.setattr(
        "github.httpx.get",
        lambda url, **kwargs: httpx.Response(200, json=responses[url]),
    )

    assert get_commits("token", "octocat/hello", 1) == ("head", "split")


def test_get_changed_files(monkeypatch):
    files = [
        {"status": "modified", "filename": "main.py"},
        {"status": "added", "filename": "new.py"},
        {"status": "removed", "filename": "deleted.py"},
        {
            "status": "renamed",
            "filename": "after.py",
            "previous_filename": "before.py",
        },
    ]
    monkeypatch.setattr(
        "github.httpx.get", lambda url, **kwargs: httpx.Response(200, json=files)
    )

    assert get_changed_files("token", "octocat/hello", 1) == [
        ("main.py", "main.py"),
        (None, "new.py"),
        ("deleted.py", None),
        ("before.py", "after.py"),
    ]


def test_download_code(monkeypatch, tmp_path):
    fake_download(
        monkeypatch,
        {
            "octocat-hello-abc/main.py": "",
            "octocat-hello-abc/src/main.py": "print('hi')",
        },
    )

    code = download_code(
        "token", "octocat/hello", "abc", ["src/main.py"], tmp_path / "head"
    )

    assert (code / "src/main.py").read_text() == "print('hi')"
    # Files that were not asked for are left out
    assert not (code / "main.py").exists()


def test_download_without_matching_files(monkeypatch, tmp_path):
    fake_download(monkeypatch, {"code/main.py": ""})

    code = download_code(
        "token", "octocat/hello", "abc", ["missing.py"], tmp_path / "head"
    )

    assert list(code.iterdir()) == []


def test_download_stays_in_folder(monkeypatch, tmp_path):
    fake_download(monkeypatch, {"code/main.py": "", "../../evil.py": ""})

    download_code(
        "token", "octocat/hello", "abc", ["../../evil.py"], tmp_path / "a" / "b"
    )

    assert not (tmp_path / "evil.py").exists()
    assert (tmp_path / "a" / "b" / "evil.py").exists()


def test_download_link_is_not_logged(monkeypatch, tmp_path, caplog):
    link = "https://codeload.github.com/hello?token=secret-link"

    def handle(request):
        if request.url.host == "api.github.com":
            return httpx.Response(302, headers={"Location": link})
        # The user's own token is only sent to the API
        assert "Authorization" not in request.headers
        return httpx.Response(200, content=make_zip({"code/main.py": ""}))

    client = httpx.Client(transport=httpx.MockTransport(handle))
    monkeypatch.setattr("github.httpx.get", client.get)
    caplog.set_level(logging.DEBUG)

    download_code(
        "secret-token", "octocat/hello", "abc", ["main.py"], tmp_path / "head"
    )

    assert "secret" not in caplog.text
