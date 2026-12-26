import pytest

from settings import get_setting


def test_setting_is_read(monkeypatch):
    monkeypatch.setenv("EXAMPLE_SETTING", "value")

    assert get_setting("EXAMPLE_SETTING") == "value"


def test_missing_setting(monkeypatch):
    monkeypatch.delenv("EXAMPLE_SETTING", raising=False)

    with pytest.raises(RuntimeError, match="EXAMPLE_SETTING is missing"):
        get_setting("EXAMPLE_SETTING")


def test_blank_setting(monkeypatch):
    monkeypatch.setenv("EXAMPLE_SETTING", "")

    with pytest.raises(RuntimeError, match="EXAMPLE_SETTING is missing"):
        get_setting("EXAMPLE_SETTING")
