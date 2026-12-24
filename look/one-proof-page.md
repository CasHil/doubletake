## Summary

On a phone, the review app shows one proof per page. The summary, warnings and green ticks come first. Each swipe up then shows the next proof, with before and after on the same screen. Wide screens still show one long page.

## Evidence

The same pull request, opened and then swiped up twice:

<img src="https://github.com/CasHil/doubletake/blob/034a0c82189ba64a85145936536659eea0282639/look/one-proof-page.png?raw=true" width="800" alt="Before, a swipe stops halfway between two proofs. After, each swipe shows one whole proof, with before and after together.">

The bars "Proof" and "Pages" are gone, because the ticks and warnings already give those numbers. A new test swipes through the demo in a browser, on two phone widths.

## Merge Danger

**Door:** two-way.

**Blast Radius:** the review app.
