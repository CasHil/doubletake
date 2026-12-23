## Summary

The README opens with a real clip of a change, before and after, followed by the workflow to copy. Repeated explanations are gone, and details moved to the docs pages that already had them.

## Evidence

Before:

![The top of the README before: a text about criteria and a picture of the review app](https://raw.githubusercontent.com/CasHil/doubletake/pr-images/look/readme-before.png)

After ([the whole page](https://github.com/CasHil/doubletake/blob/docs/sharp-readme/README.md)):

![The top of the README after: the tea list without a search field next to the one with it, then the criterion](https://raw.githubusercontent.com/CasHil/doubletake/pr-images/look/readme-after.png)

Doubletake's own recorder filmed both clips on the `search` change in `demo/`. They are cropped to fit side by side, and the green bar is the one from the pull request that fixes its colour.

A test checks that the workflow in the README is the same as the one on the start page and names the released version. Vale passes, and so do the 15 docs tests.

## Merge Danger

**Door:** two-way

**Blast Radius:** docs
