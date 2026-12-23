## Summary

Every proof clip here, on the blog and on the lesson site, and the review app now run [Doubletake 0.1.1](https://github.com/CasHil/doubletake/releases/tag/v0.1.1). A clip always ends on its green or red caption.

## Criteria

None: only the pinned Doubletake version changes, the site stays the same.

## Evidence

The `doubletake` check on this pull request runs 0.1.1.

- **Before:** `dc945f8`, a commit from before the first release, in all three workflows.
  **After:** `14532e8 # v0.1.1` in all three.

## Merge Danger

**Door:** two-way. Merging deploys the review app again; going back is changing three lines.

**Blast Radius:** CI
