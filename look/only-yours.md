## Summary

The review app only shows a pull request that is ready for you or has checks running. The rest stays on GitHub. A new setting, `nothingToCompare`, can also leave out the ones that look the same.

## Evidence

The second tab of the demo, before on the left with 5 pull requests nobody can merge, after on the right with the one whose checks run:

<img src="https://github.com/CasHil/doubletake/blob/885e98a2f7f9aec4851757c0725134c62fb962a5/look/only-yours.png?raw=true" width="800" alt="Before, a blocked pull request in a tab called Not yet with 5 in it. After, a tab called Checks running with 1 in it.">

What the app does with a pull request that looks the same:

```text
nothingToCompare: show (the default)    ready
nothingToCompare: hide                  hidden
nothingToCompare: hide, from a fork     ready
```

## Merge Danger

**Door:** two-way.

**Blast Radius:** what the review app lists. Failing pull requests are only on GitHub from now on.
