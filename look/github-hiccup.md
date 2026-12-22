## Summary

A `503` from GitHub while Doubletake looked for its comment failed the whole check, after the clips were made. It now asks again after 1, 5 and 15 seconds. Posting a new comment isn't repeated, so there is never a second one.

## Evidence

A test answers `503` once and expects the comment. It fails on the old code. The real failure: [a run in informatica](https://github.com/CasHil/informatica/actions/runs/51092773522).

## Merge Danger

**Door:** two-way.

**Blast Radius:** the comment
