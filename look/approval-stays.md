## Summary

An approval stays when a pull request only takes in its base branch, or when its checks start again. It then merges by itself once everything passes. An approval still ends when the change itself differs from what was approved.

## Evidence

New tests: the same change at other line numbers keeps the approval; one changed line, or a change that can't be read, ends it. A stacked pull request with a new commit from its base still merges after the one below it.

## Merge Danger

**Door:** two-way, but merges can't be undone. A merge still needs passing proof and green checks on the new commit.

**Blast Radius:** merging
