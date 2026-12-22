## Summary

Uses the newest Doubletake for the clips and the app. A slow Ubuntu mirror no longer holds up a run, and pages with an audio player are compared reliably.

## Criteria

None: only the version of the proof tool changes, not this site.

## Evidence

This pull request's own Doubletake comment is made with the new version. What changed: [doubletake#20](https://github.com/CasHil/doubletake/pull/20) and [doubletake#21](https://github.com/CasHil/doubletake/pull/21).

## Merge Danger

**Door:** one-way, as it changes the checks. Going back means reverting it: the merge of that revert deploys the old app again by itself.

**Blast Radius:** CI and the doubletake.cashil.dev app
