from models import SEVERITIES, Finding


def combine_findings(findings: list[Finding]) -> list[Finding]:
    """Combine findings that several rules reported for the same problem."""
    # Puts findings that can be combined next to each other
    ordered = sorted(
        findings,
        key=lambda finding: (get_group(finding), finding.start_line, -finding.end_line),
    )
    problems: list[list[Finding]] = []
    last_line = 0
    for finding in ordered:
        if (
            problems
            # Nested functions overlap, and a package can have several
            # vulnerabilities, but each one is its own problem
            and finding.category not in ["Complexity", "Dependency"]
            and get_group(problems[-1][0]) == get_group(finding)
            and finding.start_line <= last_line
        ):
            problems[-1].append(finding)
            last_line = max(last_line, finding.end_line)
        else:
            problems.append([finding])
            last_line = finding.end_line
    return [combine(problem) for problem in problems]


def get_group(finding: Finding) -> tuple[str, str, bool]:
    """Return what findings must have in common to be combined."""
    return finding.file, finding.category, bool(finding.introduced)


def combine(problem: list[Finding]) -> Finding:
    """Turn overlapping findings, sorted by line, into a single one."""
    # The rule name decides ties, so the result is always the same
    main = min(
        problem,
        key=lambda finding: (SEVERITIES.index(finding.severity), finding.rule),
    )
    # A dictionary drops repeated messages and keeps the order
    messages = dict.fromkeys(finding.message for finding in problem)
    main.other_messages = [message for message in messages if message != main.message]
    # Lets it match a later analysis where only some of the rules still report it
    main.other_fingerprints = [
        finding.fingerprint
        for finding in problem
        if finding.fingerprint and finding.fingerprint != main.fingerprint
    ]
    # The first finding's snippet includes the first line
    main.snippet = problem[0].snippet
    main.snippet_start = problem[0].snippet_start
    main.start_line = problem[0].start_line
    main.end_line = max(finding.end_line for finding in problem)
    return main
