## Summary

Doubletake now also merges waiting approvals and notifies as soon as the checks of a PR in this repo finish, next to the schedule. Only a push or a manual run still deploys, and those runs get their own queue, so a notify run can't replace a waiting deploy.

## Criteria

None: CI only, the site is unchanged.

## Evidence

GitHub started the schedule once between 05:38 and 13:07 UTC on 22 December, where about 30 runs were planned. `review-notify.yml` already uses the same trigger. This one can only be tried after the merge, because GitHub reads it from `main`.

## Merge Danger

**Door:** two-way. The step that merges approved PRs runs much more often. It runs with the secrets of this repo, but only with the code on `main`, never the code of the PR. PRs in other repos still wait for the schedule. Stacked on #128.

**Blast Radius:** merges of approved PRs, and notifications
