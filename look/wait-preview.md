## Summary

The proof job sometimes starts before Cloudflare serves the new preview, and then fails at once. It now waits up to 2 minutes for this commit's preview.

## Criteria

None: only a CI job changes, not the site.

## Evidence

[The failure on PR 136](https://github.com/CasHil/cashil.dev/actions/runs/51084847733/job/157740813801): 9 seconds after the deploy, the preview still served the previous commit.

The step run with a fake preview:

| Preview | Result |
|---|---|
| New on the 3rd try | continues |
| Never new | fails after 24 tries |
| Never new, only the description edited | skips at once, as before |

## Merge Danger

**Door:** two-way. It changes the CI checks, not the site.

**Blast Radius:** CI
