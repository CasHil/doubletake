## Summary

Moves Doubletake to the version that says once that a pull request is proven by its checks, and that sees Rust tests inside a source file. It changes three files in `.github/`, so Casper merges it.

## Criteria

None: the site stays the same, only the review app gets a new version.

## Evidence

[The change in Doubletake](https://github.com/CasHil/doubletake/pulls?q=is%3Apr+head%3Afix%2Fsay-it-once), with the review app before and after. The three workflows that name its version move together:

```diff
- f325a01ab85283b14dbbd9cf29a3ebcdb5c80673
+ e2b83b7b09fa96a40094a4ddc98f2c66bf624bdb
```

## Merge Danger

**Door:** two-way. Merging deploys the review app. Going back is changing three lines. Merge it after the change in Doubletake.

**Blast Radius:** `ci.yml` and `proof.yml` record the proof of every pull request here, on the blog and on the lesson site. `doubletake.yml` deploys the review app, where pull requests are merged. A bad version breaks both. The recording code itself is the same as in the version before.
