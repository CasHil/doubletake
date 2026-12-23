## Summary

When the checks are the proof, the review app said so three times. Now it says so once. It also sees a new Rust test inside a source file, instead of warning that there are no tests.

## Evidence

The same pull request, [54 in olaf-rs](https://github.com/CasHil/olaf-rs/pull/54), which only adds Rust tests:

| Before | After |
| --- | --- |
| <img src="https://github.com/CasHil/doubletake/blob/e725bf88e2f615710d36b05c7af18fbe97ff9c13/look/once-before.png?raw=true" width="380" alt="The list says Changes code, but no tests, Proven by its checks and Checks passed. The panel below says Proven by its checks again."> | <img src="https://github.com/CasHil/doubletake/blob/e725bf88e2f615710d36b05c7af18fbe97ff9c13/look/once-after.png?raw=true" width="380" alt="The list says Up to date with main, No sensitive files and Tests changed. Only the panel says Proven by its checks."> |

New tests cover both. A failed or running check still shows in the list, because then the checks don't count as proof.

## Merge Danger

**Door:** two-way.

**Blast Radius:** the list above the clips in the review app.
