# Analyze the code before and after a PR

A finding counts as introduced if it shows up after the PR but not at the merge base. Checking only changed lines is faster, but misses cases like a removed validation check making an untouched line unsafe. Each analysis runs the tools twice as a result.
