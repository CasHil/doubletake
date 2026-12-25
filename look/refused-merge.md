## Summary

When GitHub refuses a merge, the review app now keeps the message on screen until you close it. It names the pull request, says why, and links to it on GitHub. The message used to disappear after 12 seconds, without a link.

## Evidence

A merge that GitHub refuses with a 403, in the demo:

<img src="https://github.com/CasHil/doubletake/blob/685ce25734237c6e041506c5b615bc521b397cd4/look/refused-merge.png?raw=true" width="700" alt="Before, a message about the token that is gone 13 seconds later. After, a message that GitHub didn't merge number 128, still there 13 seconds later, with Open on GitHub and Close.">

## Merge Danger

**Door:** two-way.

**Blast Radius:** the review app.
