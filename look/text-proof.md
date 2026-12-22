## Summary

A pull request that only changes text needs no clips: the changed lines are the proof. The app shows them all, before and after, with the changed words marked. Such a pull request can now be in For you.

## Evidence

![A pull request that changes one sentence, with the changed words marked in the old and the new version](https://raw.githubusercontent.com/CasHil/doubletake/pr-images/look/text-proof.png)

It only counts when every changed file is Markdown, reStructuredText or AsciiDoc, and every changed line is shown, up to 1,000. Tests cover a file that GitHub cuts off, a renamed script, `requirements.txt` and hidden characters. Clips still go first.

## Merge Danger

**Door:** two-way.

**Blast Radius:** the review app
