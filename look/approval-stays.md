## Summary

An approval stays when a pull request only merges in its base branch, or when its checks start again. It then merges by itself once everything passes on the new commit. Any other new commit still ends it. Sending a pull request back, or adding changes by pointing it at another branch, now ends it too.

## Evidence

New tests cover each way an approval could go too far: a changed line, the same lines in a new commit, a commit without checks, a pull request sent back or pointed at another branch, and a push while approving. A stacked pull request that merged in its base still merges after the one below it.

## Merge Danger

**Door:** two-way, but merges can't be undone. A merge needs passing proof and passed checks on the new commit.

**Blast Radius:** merging
