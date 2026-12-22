## Summary

When a sent-back PR is fixed, its description now changes along with it. Before, the criteria could still ask for text that the fix had removed, so the clips failed on a correct fix.

## Criteria

None: CI only, the site is unchanged.

## Evidence

It happened on #131: the fix changed the button text back to "Copied", and both criteria still looked for the old text.

The push step was run locally with a fake `gh` and `git push`: no change, only a new description, both, a description that fails its check (the old one stays), and a fix that touches the checks (nothing is pushed or edited). The whole workflow can only be tried after the merge.

## Merge Danger

**Door:** two-way. An agent can now edit the description of a PR that Casper sent back, on any of the public repos in the review apps. It never merges.

**Blast Radius:** sent-back PRs
