## Summary

The review app has one list: pull requests that are ready, then short rows for the ones that wait for their checks. The rest is no longer shown. On a phone, each proof gets its own page.

## Criteria

None: the site stays the same, only the review app and the recorder get a new version.

## Evidence

Before and after, next to each other: [one list](https://github.com/CasHil/doubletake/pull/54), [what is left out](https://github.com/CasHil/doubletake/pull/53), [the card](https://github.com/CasHil/doubletake/pull/55) and [one proof per page](https://github.com/CasHil/doubletake/pull/60). The three workflows that name its version move together:

```diff
- 2efc9c910ef5705b17dde2da1c293dc11638fa6f
+ 3044aefd0830daf445a6287ae49d5556314112e9
```

`doubletake/settings.json` leaves out pull requests with nothing to compare:

```diff
+ "nothingToCompare": "hide",
```

## Merge Danger

**Door:** two-way. Going back is changing four lines. Merge it after [the sharper clips](https://github.com/CasHil/cashil.dev/pull/182), and once pull requests with nothing to compare are on the evening list.

**Blast Radius:** `ci.yml` and `proof.yml` record the proof of every pull request here, on the blog and on the lesson site. `doubletake.yml` deploys the review app.
