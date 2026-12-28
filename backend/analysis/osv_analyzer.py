import json
import os
import re
import subprocess
from pathlib import Path
from typing import Any

import semver
from packaging.version import Version

from models import Finding

LOCKFILES = {
    # npm, Yarn, pnpm and Bun
    "package-lock.json",
    "npm-shrinkwrap.json",
    "yarn.lock",
    "pnpm-lock.yaml",
    "bun.lock",
    # Python
    "requirements.txt",
    "uv.lock",
    "poetry.lock",
    "Pipfile.lock",
    "pdm.lock",
    "pylock.toml",
}


def run_osv_scanner(code: Path) -> list[Finding]:
    """Look up the packages in a folder's lockfiles and return the vulnerable ones.

    This sends the package names and versions to osv.dev, but no code.
    """
    lockfiles = sorted(path for path in code.rglob("*") if path.name in LOCKFILES)
    if not lockfiles:
        return []

    command = ["osv-scanner", "scan", "source", "--format", "json"]
    # Only checks the versions in the file, without looking up what they depend on
    command += ["--no-resolve"]
    # Lockfiles without packages are not an error
    command += ["--allow-no-lockfiles"]
    # Replaces the repo's own settings, which could hide vulnerabilities
    command += ["--config", "/dev/null"]
    for path in lockfiles:
        # The part before the colon is a file type, and empty means detect it
        command += ["--lockfile", f":{path}"]
    result = subprocess.run(
        command,
        # Replaces the worker's environment, which holds the app's secrets
        env={"PATH": os.environ["PATH"]},
        stdout=subprocess.PIPE,
        check=False,
    )
    # 1 means it found vulnerabilities, and anything higher is an error
    if result.returncode > 1:
        result.check_returncode()

    findings = []
    for source in json.loads(result.stdout)["results"]:
        path = Path(source["source"]["path"])
        for package in source["packages"]:
            if path.name == "requirements.txt" and not is_pinned(package, path):
                continue
            # A group holds the IDs that different databases gave one vulnerability
            for group in package["groups"]:
                findings.append(to_finding(package, group, path, code))
    return findings


def is_pinned(package: dict, path: Path) -> bool:
    """Check that a requirements file asks for one exact version of a package.

    For requests>=2.0, OSV-Scanner reports 2.0 even if a newer one gets installed.
    """
    # The same name can be written as foo-bar, foo_bar or foo.bar
    name = re.sub(r"[-_.]+", "[-_.]+", package["package"]["name"])
    version = re.escape(package["package"]["version"])
    # Extras can follow the name, such as requests[socks]==2.0
    pattern = rf"^\s*{name}\s*(\[.*\])?\s*==\s*{version}"
    text = path.read_text(encoding="utf-8", errors="replace")
    return bool(re.search(pattern, text, re.IGNORECASE | re.MULTILINE))


def to_finding(package: dict, group: dict, path: Path, code: Path) -> Finding:
    """Convert a vulnerability of a package to our own format."""
    name, version = package["package"]["name"], package["package"]["version"]
    advisories = [
        advisory
        for advisory in package["vulnerabilities"]
        if advisory["id"] in group["ids"]
    ]
    # Some databases have no summary, so another one is used if possible
    described = [advisory for advisory in advisories if advisory.get("summary")]
    main = (described or advisories)[0]
    rule = main["id"]
    message = main.get("summary") or "Known vulnerability"
    score = group["max_severity"]
    # Any of the merged advisories can be the one that says so
    malicious = any(id.startswith("MAL-") for id in group["ids"])
    if not score and not malicious:
        message += ". It has no severity rating, so Medium is an estimate."
    return Finding(
        rule=rule,
        severity=get_severity(malicious, score),
        category="Dependency",
        message=message,
        file=path.relative_to(code).as_posix(),
        # The problem is the package, not a line of code
        start_line=1,
        end_line=1,
        snippet="",
        package=name,
        version=version,
        fixed_version=get_fixed_version(package["package"], advisories),
        advisory_url=f"https://osv.dev/{rule}",
        advisory_details=main.get("details"),
    )


def get_fixed_version(package: dict, advisories: list[dict]) -> str | None:
    """Return the first version after the current one that has the fix, if any."""
    current = parse_version(package["version"], package["ecosystem"])
    if not current:
        return None
    # Every release line can have its own fix, such as 3.2.5 and 4.0.1
    fixes = []
    for advisory in advisories:
        for affected in advisory.get("affected", []):
            # An advisory can also list other packages, with their own fixes
            if affected.get("package", {}).get("name") != package["name"]:
                continue
            for versions in affected.get("ranges", []):
                # These hold commits instead of versions
                if versions["type"] == "GIT":
                    continue
                for event in versions["events"]:
                    fix = parse_version(event.get("fixed", ""), package["ecosystem"])
                    if fix and fix > current:
                        fixes.append((fix, event["fixed"]))
    return min(fixes)[1] if fixes else None


def parse_version(text: str, ecosystem: str) -> Any:
    """Convert a version to an object that can be compared, or None if it's invalid.

    As text, 2.10 would come before 2.9. Python and npm also have different rules.
    """
    try:
        return semver.Version.parse(text) if ecosystem == "npm" else Version(text)
    except ValueError:
        return None


def get_severity(malicious: bool, score: str) -> str:
    """Convert a CVSS score, from 0 to 10, to our own scale."""
    # Malicious packages often have no score
    if malicious:
        return "Critical"
    if not score:
        return "Medium"
    if float(score) >= 9:
        return "Critical"
    if float(score) >= 7:
        return "High"
    return "Medium" if float(score) >= 4 else "Low"
