## Summary

The app shows each pull request as soon as it loads. An answer cut off halfway is asked for again instead of showing "The app answered 200", and a failed refresh keeps the cards on screen.

## Evidence

Left: before, when an answer is cut off. Middle: now. Right: the first cards, while the rest still load.

![Before, after and while loading](https://raw.githubusercontent.com/CasHil/doubletake/pr-images/look/load-feed.png)

With a made-up slow server and eight sample pull requests, the first card shows after 0.9 seconds. It was 5.0. The card on screen stays in place while others arrive.

## Merge Danger

**Door:** two-way. Reverting restores the old loading.

**Blast Radius:** the review app
