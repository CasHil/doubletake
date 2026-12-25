## Summary

The review app has one list: pull requests that are ready, then short rows for the ones that wait for their checks. The rest is no longer shown. On a phone, each proof gets its own page. A merge that GitHub refuses says why.

## Criteria

None: the site stays the same, only the review app and the recorder get a new version.

## Evidence

Before and after, next to each other: [one list](https://github.com/CasHil/doubletake/pull/54), [what is left out](https://github.com/CasHil/doubletake/pull/53), [the card](https://github.com/CasHil/doubletake/pull/55), [one proof per page](https://github.com/CasHil/doubletake/pull/60) and [a refused merge](https://github.com/CasHil/doubletake/pull/77). The three workflows that name its version move together:

```diff
- 2efc9c910ef5705b17dde2da1c293dc11638fa6f
+ 6eee87a45d2cadea5042ec0faaf590c7985145ed
```

`doubletake/settings.json` leaves out pull requests with nothing to compare:

```diff
+ "nothingToCompare": "hide",
```

## Merge Danger

**Door:** two-way. Going back is changing four lines. Merge it once pull requests with nothing to compare are [on the approval list](https://github.com/CasHil/cashil.dev/pull/202).

**Blast Radius:** `ci.yml` and `proof.yml` record the proof of every pull request here, on the blog and on the lesson site. `doubletake.yml` deploys the review app.
