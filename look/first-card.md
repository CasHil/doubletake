## Summary

The browser tests of the review app expect #128 as the first card, but cards show in the order they arrive. The other answers now wait until #128 is there. The app doesn't change.

## Evidence

Both runs with the answer for #128 delayed by 300 ms:

| | Pass | Fail |
| --- | --- | --- |
| Before | 2 | 6 |
| After | 8 | 0 |

It failed by chance in [a pull request that doesn't touch the app](https://github.com/CasHil/doubletake/pull/71).

## Merge Danger

**Door:** two-way.

**Blast Radius:** one test file.
