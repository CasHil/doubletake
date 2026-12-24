## Summary

The review app only shows a pull request that is ready for you or waits for its checks. The rest stays on GitHub. A new setting, `nothingToCompare`, can also leave out the ones that look the same.

## Evidence

The second tab of the demo, before on the left, after on the right. Of its 5 pull requests, 3 can't merge and are gone, 1 looks the same and moved to For you, and 1 is waiting for its checks:

<img src="https://github.com/CasHil/doubletake/blob/cb9a31abb035691eb612eb79ef989301c189e44a/look/only-yours.png?raw=true" width="800" alt="Before, a blocked pull request in a tab called Not yet with 5 in it. After, a tab called Checking with 1 in it.">

What the app does with a pull request that looks the same:

```text
nothingToCompare: show (the default)    ready
nothingToCompare: hide                  hidden
nothingToCompare: hide, from a fork     ready
```

## Merge Danger

**Door:** two-way.

**Blast Radius:** what the review app lists. Pull requests that fail, conflict or wait for a colleague are only on GitHub from now on, also when you approved them earlier. That approval still counts once they pass.
