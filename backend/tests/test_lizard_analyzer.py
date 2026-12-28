import pytest

from analysis.lizard_analyzer import run_lizard


def python_function(name, score, indent=""):
    """Return a function with the given complexity."""
    # A function starts at 1, and each if adds 1
    lines = [f"def {name}(x):"]
    for number in range(score - 1):
        lines += [f"    if x == {number}:", "        x += 1"]
    lines.append("    return x")
    return "".join(f"{indent}{line}\n" for line in lines)


def test_finds_a_complex_function(tmp_path):
    (tmp_path / "src").mkdir()
    code = "import os\n\n\n" + python_function("busy", 12)
    (tmp_path / "src/main.py").write_text(code)

    [finding] = run_lizard(tmp_path)

    assert finding.category == "Complexity"
    assert finding.severity == "Low"
    assert finding.rule
    assert "busy" in finding.message
    assert "12" in finding.message
    assert finding.file == "src/main.py"
    assert (finding.start_line, finding.end_line) == (4, 27)
    assert finding.snippet.startswith("import os\n\n\ndef busy(x):\n")
    assert finding.snippet_start == 1


@pytest.mark.parametrize(
    ("score", "severities"),
    [
        (1, []),
        (10, []),
        (11, ["Low"]),
        (15, ["Low"]),
        (16, ["Medium"]),
        (25, ["Medium"]),
        (26, ["High"]),
        (60, ["High"]),
    ],
)
def test_severity_depends_on_the_score(tmp_path, score, severities):
    (tmp_path / "main.py").write_text(python_function("busy", score))

    assert [finding.severity for finding in run_lizard(tmp_path)] == severities


def test_measures_each_function(tmp_path):
    functions = [("first", 12), ("simple", 2), ("second", 20)]
    code = "\n\n".join(python_function(name, score) for name, score in functions)
    (tmp_path / "main.py").write_text(code)

    findings = run_lizard(tmp_path)

    assert sorted(finding.severity for finding in findings) == ["Low", "Medium"]


def test_measures_nested_functions_separately(tmp_path):
    inner = python_function("inner", 12, indent="    ")
    outer = python_function("outer", 12)
    # Puts the inner function on the lines after "def outer"
    code = outer.replace("def outer(x):\n", f"def outer(x):\n{inner}")
    (tmp_path / "main.py").write_text(code)

    findings = run_lizard(tmp_path)

    assert sorted((f.start_line, f.end_line) for f in findings) == [(1, 48), (2, 25)]


@pytest.mark.parametrize("extension", ["js", "jsx", "ts", "tsx"])
def test_javascript_and_typescript(tmp_path, extension):
    lines = "".join(f"  if (x === {number}) x++\n" for number in range(11))
    code = f"function busy(x) {{\n{lines}  return x\n}}\n"
    (tmp_path / f"main.{extension}").write_text(code)

    [finding] = run_lizard(tmp_path)

    assert finding.severity == "Low"
    assert (finding.start_line, finding.end_line) == (1, 14)


def test_skips_files_that_are_not_code(tmp_path):
    # Lizard would read an unknown file as if it were C
    lines = "".join(f"  if (x == {number}) x++;\n" for number in range(20))
    text = f"int busy(int x) {{\n{lines}}}\n"
    (tmp_path / "notes.txt").write_text(text)
    (tmp_path / "Makefile").write_text(text)
    (tmp_path / "logo.png").write_bytes(b"\x89PNG\x00\xff\xfe")

    assert run_lizard(tmp_path) == []


def test_includes_ignored_and_identical_files(tmp_path):
    # Lizard's own search for files leaves both of these out
    (tmp_path / ".gitignore").write_text("ignored.py\n")
    (tmp_path / "ignored.py").write_text(python_function("busy", 12))
    (tmp_path / "copy.py").write_text(python_function("busy", 12))

    findings = run_lizard(tmp_path)

    assert sorted(finding.file for finding in findings) == ["copy.py", "ignored.py"]


def test_code_with_mistakes(tmp_path):
    (tmp_path / "broken.py").write_text("def broken(:\n    if ((\n")
    (tmp_path / "bytes.py").write_bytes(b"\xff\xfe\x00 not text \x80")
    (tmp_path / "empty.py").write_text("")

    assert run_lizard(tmp_path) == []
