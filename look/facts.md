## Summary

Each pull request in the review app now lists what a developer checks before merging: proof on this commit, checks, how far behind it is, sensitive files and missing tests. It says "not checked" for what the app doesn't know, and never "safe". It also shows the size.

## Evidence

![A pull request on a wide screen, with two things to look at](https://raw.githubusercontent.com/CasHil/doubletake/pr-images/look/facts-desktop.png)

![Two pull requests on a phone](https://raw.githubusercontent.com/CasHil/doubletake/pr-images/look/facts-phone.png)

New tests cover each line of the list, also when GitHub doesn't answer. A commit without any checks no longer counts as "checks passed".

## Merge Danger

**Door:** two-way. The list only informs: it doesn't change when a pull request can merge. It goes by file names, so it can miss a risky change. Two more calls to GitHub per pull request.

**Blast Radius:** review app only
