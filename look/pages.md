## Summary

Shows what a pull request changed besides its criteria. List pages in the new `pages` input: Doubletake opens each one on both branches and shows those that look different. When the description says that nothing visible changes, a page that looks different keeps it from passing.

## Evidence

![The list before merging, and a page before and after, on a phone and on a wide screen](https://raw.githubusercontent.com/CasHil/doubletake/pr-images/look/pages.png)

A new test compares five pages of the test app. One looks the same, one is different, and three can't be compared: a page that changes on every visit, a page with a server error, and an address outside the app.

## Merge Danger

**Door:** two-way. Without `pages`, nothing is compared. `results.json` goes to version 2, so the recorder and the review app have to be updated together: until then the app calls older proof unreadable.

**Blast Radius:** recorder and review app
