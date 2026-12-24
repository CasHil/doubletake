## Summary

The tests that read a clip now close each picture after use. They kept every picture in memory, and on a busy machine the browser could stop halfway.

## Evidence

A run that stopped, [on a pull request that doesn't touch clips](https://github.com/CasHil/doubletake/actions/runs/51517965919/job/159214818189):

```text
not ok 60 - the whole window shows when the steps say what should be gone, or end without looking
  error: 'page.evaluate: Target page, context or browser has been closed'
```

The most memory the browser used while it read `docs/images/search-after.webp` twice at once, with the same result:

```text
before   2235 MB
after    1224 MB
```

## Merge Danger

**Door:** two-way.

**Blast Radius:** the tests only.
