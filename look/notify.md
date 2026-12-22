## Summary

Every 15 minutes, and after each deploy, Doubletake now merges the PRs that were approved but still had to wait. Then it sends a phone notification for each PR that turned ready, to phones that turned notifications on in the app.

## Criteria

None: the site's pages don't change. This adds a schedule to a separate app.

## Evidence

Nothing has run yet: it only starts on main. The merging and the notifications are tested in CasHil/doubletake (`merge.test.ts`, `notify.test.ts`, `push.test.ts`), not yet on a real phone.

## Merge Danger

**Door:** one-way, because it changes CI. From then on, the schedule and every deploy merge PRs that were approved in doubletake.cashil.dev, once their checks are green. The new step uses the same secrets as the deploy step. Removing the schedule stops it.

**Blast Radius:** every repo in doubletake/settings.json
