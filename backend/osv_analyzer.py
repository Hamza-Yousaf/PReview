import json
import os
import re
import subprocess
from pathlib import Path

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
    rule = group["ids"][0]
    # Some databases have no summary
    summaries = [
        vulnerability["summary"]
        for vulnerability in package["vulnerabilities"]
        if vulnerability["id"] in group["ids"] and vulnerability.get("summary")
    ]
    summary = summaries[0] if summaries else "Known vulnerability"
    message = f"{name} {version}: {summary} ({rule})"
    score = group["max_severity"]
    if not score and not rule.startswith("MAL-"):
        message += ". It has no severity rating, so Medium is an estimate."
    return Finding(
        rule=rule,
        severity=get_severity(rule, score),
        category="Dependency",
        message=message,
        file=path.relative_to(code).as_posix(),
        # The problem is the package, not a line of code
        start_line=1,
        end_line=1,
        snippet="",
    )


def get_severity(rule: str, score: str) -> str:
    """Convert a CVSS score, from 0 to 10, to our own scale."""
    # Malicious packages have no score
    if rule.startswith("MAL-"):
        return "Critical"
    if not score:
        return "Medium"
    if float(score) >= 9:
        return "Critical"
    if float(score) >= 7:
        return "High"
    return "Medium" if float(score) >= 4 else "Low"
