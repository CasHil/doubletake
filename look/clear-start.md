## Summary

Makes Doubletake quicker to understand and set up. The README says what it does in one sentence, has three steps to start, and drops the "Works with" table. The first pull request now shows a clip.

## Evidence

The whole README, before and after ([read it](https://github.com/CasHil/doubletake/blob/docs/clear-start/README.md)):

| Before: 760 words | After: 480 words |
| --- | --- |
| ![The README before](https://raw.githubusercontent.com/CasHil/doubletake/pr-images/look/start-before.png) | ![The README after](https://raw.githubusercontent.com/CasHil/doubletake/pr-images/look/start-after.png) |

Someone new followed the old pages on a fresh Vite app, and these were the problems:

| Problem | Now |
| --- | --- |
| The pull request that adds the workflow failed, because it had no criteria | A description to copy |
| The advice to use a template showed no file, and a bare heading fails | A template to copy, with an example in it |
| The skill was in the last sentence, without a way to install it | Step 2, with one command |
| Nothing about Dependabot, which has no criteria | One line to skip it |

The new first pull request, played with the recorder on that app:

```
start: npm run preview -- --port "$PORT"    pass, with a clip
start: no-such-command                      unchecked: The start command exited with code 127
```

The docs tests pass, and check that the workflow and the versions are the same everywhere.

## Merge Danger

**Door:** two-way

**Blast Radius:** docs and skill
