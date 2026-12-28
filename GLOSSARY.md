# PReview

PReview analyzes a GitHub pull request before it is merged and reports the problems it finds. These are the terms used in the code, the interface and the tickets.

## Analysis

**Analysis**:
One run of the Analyzers against the files a pull request changes, at a specific commit. It is a permanent record and is never updated for later commits.
_Avoid_: Scan, review, check, report

**Analyzer**:
One of the tools that examines code during an Analysis and produces Findings.
_Avoid_: Scanner, engine, plugin

**Partial Analysis**:
An Analysis in which at least one Analyzer failed, so its Findings are incomplete.
_Avoid_: Failed (means no Analyzer produced results), incomplete

**Outdated Analysis**:
An Analysis whose pull request has received new commits since it ran.
_Avoid_: Stale, expired, invalid

## Findings

**Finding**:
A single problem reported by an Analysis.
_Avoid_: Issue (means a GitHub issue), alert, warning, violation

**Introduced Finding**:
A Finding that is present after the pull request's changes but not before them, whether or not it is on a changed line. A Complexity Finding is also Introduced when the function was already over the limit and the pull request made it worse.
_Avoid_: New finding

**Existing Finding**:
A Finding in a file the pull request changes that was already present before those changes.
_Avoid_: Old finding, legacy finding

**Severity**:
How serious a Finding is: Critical, High, Medium or Low. Every Analyzer's own rating is converted to this scale.
_Avoid_: Priority, level, risk

**Category**:
The kind of problem a Finding describes: Security, Bug, Complexity or Dependency.
_Avoid_: Type, tag, maintainability

## History

**Comparison**:
The difference between an Analysis and the previous Analysis of the same pull request, grouping Findings as Resolved, Remaining or Added.
_Avoid_: Diff (means the pull request's code changes), delta

**Resolved Finding**:
A Finding that was in the previous Analysis but is not in the current one.
_Avoid_: Fixed, closed, dismissed

**Added Finding**:
A Finding that is in the current Analysis but was not in the previous one. This is separate from being Introduced, which compares against the code before the pull request.
_Avoid_: New finding, Introduced Finding
