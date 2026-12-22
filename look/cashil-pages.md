## Summary

Moves Doubletake to its newest version and lets it compare the five pages of the site, plus the home page in Dutch and dark mode on a phone. A PR also shows what changed besides its criteria, and one that says `None:` now fails when a page looks different.

## Criteria

None: CI and the review app only, the site is unchanged.

## Evidence

Doubletake ran on this PR's own preview at the new version: 0 of 6 pages look different from main, in about a minute. In a local run with one changed heading, only `/work-experience` showed up as different.

## Merge Danger

**Door:** two-way, by moving both pins back. Merge after #123: the recorder and doubletake.cashil.dev have to move together, because the results have a new format. The Doubletake job isn't a required check.

**Blast Radius:** PRs, and the doubletake.cashil.dev app
