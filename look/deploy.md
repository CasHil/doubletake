## Summary

Moves doubletake.cashil.dev to the version of the review app that looks like a pull request page. When checks are green but GitHub still blocks a merge, the app now names a branch rule or review as the cause.

## Criteria

None: the site's pages don't change. This updates a separate app behind a login.

## Evidence

![Desktop, before and after](https://raw.githubusercontent.com/CasHil/doubletake/pr-images/look/desktop.png)

## Merge Danger

**Door:** two-way. Merging deploys the new commit of CasHil/doubletake with the existing secrets. Putting the old commit back undoes it.

**Blast Radius:** doubletake.cashil.dev: its look, and the server's message for a merge that GitHub blocks
