## Summary

Uses the newest Doubletake. The app shows each pull request as soon as it loads, and asks again when an answer is cut off instead of showing "The app answered 200".

## Criteria

None: only the version of the proof tool changes, not this site.

## Evidence

Before, after and while loading are pictured in [doubletake#23](https://github.com/CasHil/doubletake/pull/23).

## Merge Danger

**Door:** one-way, as it changes the checks. Going back means reverting it: the merge of that revert deploys the old app again by itself.

**Blast Radius:** CI and the doubletake.cashil.dev app
