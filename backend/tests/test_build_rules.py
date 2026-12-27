from build_rules import combine_rules

RULE = """
rules:
  - id: {id}
    metadata:
      category: {category}
"""


def test_combines_rules(tmp_path):
    files = {
        "python/flask/debug.yaml": RULE.format(id="debug", category="security"),
        "python/django/debug.yaml": RULE.format(id="debug", category="security"),
        "typescript/loop.yml": RULE.format(id="loop", category="correctness"),
        # Left out: a style rule, a test example and another language
        "python/names.yaml": RULE.format(id="names", category="best-practice"),
        "python/debug.test.yaml": "example: true",
        "java/debug.yaml": RULE.format(id="debug", category="security"),
    }
    for name, text in files.items():
        file = tmp_path / name
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(text)

    assert [rule["id"] for rule in combine_rules(tmp_path)] == [
        "python.django.debug",
        "python.flask.debug",
        "typescript.loop",
    ]
