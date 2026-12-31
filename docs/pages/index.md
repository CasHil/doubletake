# See the before and after of every pull request

This GitHub Action films your app and puts the clip in a comment.

<p class="actions"><a href="start.md">Set it up</a> <a href="demos.md">See it on real apps</a></p>

## You write what should work

The clip above comes from these lines in the description of a pull request. You write them, or
your coding agent does:

```md
## Criteria

1. **You can switch to dark mode**
   Given /
   - When click "Dark mode"
   - Then see "Light mode"
```

## A green tick has to be earned

A criterion passes only when it **holds after the change, and not before**. One that already held
says nothing about your change, so it fails. When something couldn't be played, Doubletake
says so, and never calls it a pass. [What a green tick means](verdicts.md)

## Then you decide

Watch the clip, and merge the pull request or ask for a change. You can also do that from your phone, with [the review app](review.md) on your own Cloudflare account.

## When it fits

- Your code is on GitHub, and your web app starts with a command or already runs at a URL. It can
  be in [any language](apps.md).
- You want to see whether a change does what was asked. It doesn't replace your tests or a code
  review, and it can't show a change that nobody sees in a browser.
- There is no Doubletake server. It runs on your own GitHub Actions, and it's free and
  [open source](https://github.com/CasHil/doubletake).

This is still an early version. Read [what to trust](security.md) before you rely on it.
