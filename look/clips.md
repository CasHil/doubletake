## Summary

Plays each criterion with Doubletake too: on main and on the PR, with both takes side by side. They show up in doubletake.cashil.dev and in a comment on the PR. A small script, listed in `knip.json`, sets the site's language and theme first. The current clips keep running next to it.

## Criteria

None: CI only, the site is unchanged.

## Evidence

Played on PR 77's own three criteria, with its commit against the one before it: all three pass, and the two new ones fail on the old commit. The dark criterion films in dark mode only with the script, because the site doesn't follow the system's dark mode.

## Merge Danger

**Door:** one-way, because it changes CI and `knip.json`. The job runs CasHil/doubletake at a pinned commit, and may write to this repo and its PRs. Removing the job undoes it, apart from the `doubletake-clips` branch it creates. `check` stays the only required check.

**Blast Radius:** PRs only
