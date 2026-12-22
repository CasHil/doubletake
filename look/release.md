## Summary

Prepares version 0.1.0: the version number, a changelog with the known limits, what each version number means, and examples that name the exact version instead of `main`. Both examples to copy have now run on GitHub.

## Evidence

The versions that the docs and examples name, with how often:

Before:

```
      1 "version": "0.0.0"
      4 doubletake/action@main
      1 ref: main
```

After:

```
      1 "version": "0.1.0"
      4 doubletake/action@v0.1.0
      1 ref: v0.1.0
```

A new test fails when one of them differs from `package.json`.

**Known limits in the changelog:** anyone who can push can fake a pass; Chromium and GitHub only, no forks; Claude can't delete or rename files in `examples/send-back.yml`.

**The two examples, run in a private test repository:**

| Tried | What happened |
| --- | --- |
| Review app: deploy | The app was up. `/` and `/api/prs` sent a visitor to the login, the icon answered 200 |
| Send back: "Call it …, end the sentence with an exclamation mark" | Claude changed both, and the push started the checks |
| Send back: a fix that touches `.github/` | `The fix touches .github/, so it was not pushed.` |
| Send back: a review of an older commit | `The pull request got new commits after this review.` |

Two lines differed: the review app used the commit of this branch, because the tag doesn't exist yet, and Claude logged in with a subscription instead of an API key. The `.github/` case used a script in place of Claude.

## Merge Danger

**Door:** one-way once the tag `v0.1.0` exists, because others can depend on it. The examples only work from the moment that tag is there, so merge and tag together.

**Blast Radius:** docs and examples
