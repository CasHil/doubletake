## Summary

A page with an audio or video player could look different while nothing changed: Chrome draws the loaded part of the bar at a random moment. Doubletake now waits until the sound is loaded and redraws the player before it takes the picture.

## Evidence

I compared a page of olaf.cashil.dev with itself, on a desktop and a phone.

| | Comparisons that went wrong |
|---|---|
| **Before** | 3 of 12 |
| **After** | 0 of 48 |

[This comment](https://github.com/CasHil/olaf-rs/pull/44#issuecomment-7957001192) shows the real mistake. The new test is a page with a player that has to stay the same.

## Merge Danger

**Door:** two-way. A long video that doesn't load within five seconds is compared as it is, as before.

**Blast Radius:** page comparison
