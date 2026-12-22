## Summary

Moves Doubletake to its newest version and lets it compare the five pages of the site, plus the home page in Dutch and dark mode on a phone. A PR then also shows what changed besides its criteria.

## Criteria

None: CI and the review app only, the site is unchanged.

## Evidence

Played locally on two copies of the built site with the six pages listed here, in about 20 seconds. Equal copies: all six look the same. One heading changed: only `/work-experience` shows up as different.

## Merge Danger

**Door:** two-way. Merge after #123. The recorder and doubletake.cashil.dev move together, because the results have a new format. A description that says `None:` now fails the Doubletake job when a page does look different.

**Blast Radius:** PRs only
