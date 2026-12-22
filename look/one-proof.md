## Summary

A pull request now gets one proof, from Doubletake: the clips, and 17 page views compared with main, up from six. The old clips job and the old screenshot comparison are gone. The review feed on review.cashil.dev reads the same results.

## Evidence

Before, a pull request ran `check`, `proof`, `clips`, `doubletake` and `size`, and played every criterion twice. Now it runs `check`, `preview`, `doubletake` and `size`. This pull request runs the new jobs itself.

New tests: the feed shows a page that looks different, waits for the results of its own commit, and merges by itself only when every page is the same.

## Criteria

None: only the checks and the review feed change, not the site.

## Merge Danger

**Door:** two-way

- The scrolled page and the opened phone menu are no longer compared, because Doubletake doesn't click on listed pages.
- An open pull request without results from Doubletake waits in the feed until its next push.
- The blog and informatica keep the old proof.

**Blast Radius:** checks
