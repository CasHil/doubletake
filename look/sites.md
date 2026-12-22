## Summary

The blog and informatica get Doubletake too. The workflow they call now puts the base branch and the PR on their own preview address, and Doubletake films both. Review.cashil.dev reads its results. The old proof tools are gone.

## Criteria

None: only the CI of other sites and the review app change, not this site.

## Evidence

Tried on the blog with a draft pull request that calls this branch: [CasHil/blog#34](https://github.com/CasHil/blog/pull/34).

| Before | After |
|---|---|
| Two comments: screenshots and clips | One comment, with a before clip next to the after clip |
| "Before" is the live site, which can be behind main | "Before" is the base branch, built in the same run |
| An edited blog description waits for the next push | It replays at once |

`doubletake/` is now a door, as `proof/` was: only Casper merges a change to it.

## Why this can't be split

The lint ratchet refuses files nothing uses, so the old tools have to go in the PR that stops calling them. Fewer than 400 of the changed lines are not that removal.

## Merge Danger

**Door:** two-way. The blog and informatica call this workflow from `main`, so it holds for their next push. Reverting this brings the old workflow and `proof/` back together, and their push after that runs them again. The `before-N` previews and `doubletake-clips` branches stay behind unused.

**Blast Radius:** CI
