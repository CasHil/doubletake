## Summary

Clips are twice as sharp, with 25 pictures a second and true colours. They're animated WebP pictures now, because a GIF has only 256 colours. The review app and GitHub show them as they are.

## Evidence

The same spot in the same clip, at the same size:

| Before | After |
| --- | --- |
| <img src="https://github.com/CasHil/doubletake/blob/e1648dea39771d08e9ae22aeea8ec26b6e5521a0/look/sharp-old.png?raw=true" width="400" alt="A clip of a tea list with blurred letters."> | <img src="https://github.com/CasHil/doubletake/blob/e1648dea39771d08e9ae22aeea8ec26b6e5521a0/look/sharp-new.png?raw=true" width="400" alt="The same tea list with crisp letters."> |

The next pull request in this stack shows both kinds of clips moving.

## Merge Danger

**Door:** two-way.

**Blast Radius:** every new clip. Clips that are already published stay GIFs, and the review app shows both.
