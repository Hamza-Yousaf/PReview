"""Combine Semgrep's published rules into one file.

Semgrep takes about 40 seconds to read them as hundreds of separate files.
The Dockerfile runs this once, so analyses don't have to wait for it.
"""

import json
import sys
from pathlib import Path

from ruamel.yaml import YAML

LANGUAGES = ["python", "javascript", "typescript"]

# The other categories, such as best-practice, are about style
CATEGORIES = ["security", "correctness"]


def combine_rules(folder: Path) -> list[dict]:
    combined = []
    for language in LANGUAGES:
        # Rule files end in .yaml or .yml
        for file in sorted((folder / language).rglob("*.y*ml")):
            # Some files are examples for testing the rules
            if ".test." in file.name:
                continue
            content = YAML(typ="safe").load(file)
            for rule in content["rules"]:
                if rule["metadata"]["category"] in CATEGORIES:
                    # Two rules can share a name, so the folder is added to it
                    path = file.parent.relative_to(folder)
                    rule["id"] = ".".join([*path.parts, rule["id"]])
                    combined.append(rule)
    return combined


if __name__ == "__main__":
    rules = combine_rules(Path(sys.argv[1]))
    Path(sys.argv[2]).write_text(json.dumps({"rules": rules}))
    print(f"Combined {len(rules)} rules")
