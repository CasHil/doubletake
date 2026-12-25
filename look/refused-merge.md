## Summary

When GitHub refuses a merge, the review app now says why above the buttons of that pull request, with a link to it on GitHub. It stays there until a new commit or a reload of the app. The message used to disappear after 12 seconds.

## Evidence

A merge that GitHub refuses with a 403, in the demo:

<img src="https://github.com/CasHil/doubletake/blob/2d7eac683d1bf0952c34a60e1f22228a3f6cdf60/look/refused-merge.png?raw=true" width="700" alt="Before, a message about the token that is gone 13 seconds later. After, a line above the buttons says GitHub didn't merge this, why, and Open on GitHub, still there 13 seconds later.">

The line also stays after merging another pull request, and when the list refreshes. It says "at least contents=write", because GitHub can ask for more than the permission it names.

## Merge Danger

**Door:** two-way.

**Blast Radius:** the review app.
