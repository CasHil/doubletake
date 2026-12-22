## Summary

When a sent-back PR is fixed, its description now changes along with it. Before, the criteria could still ask for text that the fix had removed, so the clips failed on a correct fix.

## Criteria

None: CI only, the site is unchanged.

## Evidence

It happened on #131: the fix changed the button text back to "Copied", and both criteria still looked for the old text.

The push step was run locally ten times with a fake `gh` and `git push`. It never loses a fix because of the description. It keeps the old description when the new one fails its check, repeats six words in a row from the feedback, or can't be saved, and puts the old one back when the push is refused. The whole workflow can only be tried after the merge.

## Merge Danger

**Door:** two-way. An agent can now edit the description of a PR that Casper sent back, on any of the public repos in the review apps. It never merges. The check on quotes doesn't catch a paraphrase of the feedback; only the prompt forbids that.

**Blast Radius:** sent-back PRs
