## Summary

A pull request that builds on another one shows up in the review app once that one merged. A review of yours that GitHub dismissed counts as your turn again.

## Evidence

The top of a stack, before on the left. After, it only appears once #131 below it merged, ready to merge:

<img src="https://github.com/CasHil/doubletake/blob/da6bbaadb1d60d300eea72e7c04f3c8408e0ad7c/look/turn.png?raw=true" width="800" alt="Before, pull request 132 waits in Not yet with an Approve button. After, it is in For you with a Merge button, once 131 merged.">

What the app says about a pull request with green checks, after GitHub dismissed your review of it:

```text
before   waiting: Checks are green, but a branch rule or a review on GitHub still blocks it
after    ready: Ready to merge
```

Merging it gives your review again.

## Merge Danger

**Door:** two-way.

**Blast Radius:** the review app. You can no longer approve the top of a stack ahead of time.
