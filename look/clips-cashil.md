## Summary

Moves Doubletake to the version with sharper, smoother clips, a real pointer, a moving camera and refined captions. It changes three files in `.github/`.

## Criteria

None: the site stays the same, only the review app and the recorder get a new version.

## Evidence

Old and new clips next to each other: [sharper clips](https://github.com/CasHil/doubletake/pull/49), and [camera, pointer and captions](https://github.com/CasHil/doubletake/pull/50). The three workflows that name its version move together:

```diff
- 4e0ce6aeb87bbada1fd17e8d8713dd4789932d37
+ 2efc9c910ef5705b17dde2da1c293dc11638fa6f
```

## Merge Danger

**Door:** two-way. Going back is changing three lines. Merge it after the two changes in Doubletake.

**Blast Radius:** `ci.yml` and `proof.yml` record the proof of every pull request here, on the blog and on the lesson site. `doubletake.yml` deploys the review app.
