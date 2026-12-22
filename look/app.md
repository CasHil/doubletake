## Summary

Gives the review app the look of a pull request page. Each criterion reads like a changed file: before in the minus column, after in the plus column. Wide screens also list every open pull request. A merge that GitHub blocks after green checks now says so.

## Evidence

Before on the left, after on the right.

![Desktop, before and after](https://raw.githubusercontent.com/CasHil/doubletake/pr-images/look/desktop.png)

![Phone with a failing criterion, before and after](https://raw.githubusercontent.com/CasHil/doubletake/pr-images/look/phone.png)

All 159 tests pass. Merging, undo, sending back, both swipes and the keyboard were tried in Chromium.

## Merge Danger

**Door:** two-way. Over 400 lines, because it replaces the whole stylesheet. Stacked on the captions. Needs Safari 17.5 or Chrome 123.

**Blast Radius:** review app only: its look, and one message about why a merge waits
