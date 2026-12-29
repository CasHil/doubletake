# See the before and after of every pull request

Doubletake is a GitHub Action. It plays the steps in your pull request in a real browser, before
the change and after it, and puts one clip with before next to after in a comment.

<p class="actions"><a href="start.md">Get started</a> <a href="demos.md">See it on real apps</a></p>

<figure class="takes">
<figcaption><b>Before.</b> You can't split the bill yet, so this doesn't hold.</figcaption>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="../images/clip-split-still.webp"><img src="../images/clip-split.webp" width="1040" height="2084" alt="Before: A bill of €80, with no way to split it. The clip ends on: Nothing on the page says &quot;How many people?&quot;. After: Someone types 4 and clicks Split the bill, and the page says €20 each. The clip ends on a tick."></picture>
<figcaption><b>After.</b> It says "€20 each", so it holds.</figcaption>
</figure>

## You write what should work

The clips above come from these lines in the description of a pull request. You write them, or
your coding agent does:

```md
## Criteria

1. **Splitting the bill shows what each person pays**
   Given /
   - When type "4" into "How many people?"
   - And click "Split the bill"
   - Then see "€20 each"
```

## A green tick has to be earned

A criterion passes only when it **holds after the change, and not before**. One that already held
says nothing about your change, so it fails. When something couldn't be played, Doubletake
says so, and never calls it a pass. [What a green tick means](verdicts.md)

## Then you decide

This is the comment that Doubletake puts under the pull request:

<picture><source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="../images/comment-dark-still.webp"><source media="(prefers-reduced-motion: reduce)" srcset="../images/comment-light-still.webp"><source media="(prefers-color-scheme: dark)" srcset="../images/comment-dark.webp"><img src="../images/comment-light.webp" width="1524" height="1238" loading="lazy" alt="The comment: 1 of 1 criteria pass. Under it the steps, and a clip: before, a bill of €80 with no way to split it. After, someone types 4 and clicks Split the bill, and the page says €20 each."></picture>

Watch the clip, and merge the pull request or ask for a change. You can also do that from your phone, with [the review app](review.md) on your own Cloudflare account.

## When it fits

- Your code is on GitHub, and your web app starts with a command or already runs at a URL. It can
  be in [any language](apps.md).
- You want to see whether a change does what was asked. It doesn't replace your tests or a code
  review, and it can't show a change that nobody sees in a browser.
- There is no Doubletake server. It runs on your own GitHub Actions, and it's free and
  [open source](https://github.com/CasHil/doubletake).

This is still an early version. Read [what to trust](security.md) before you rely on it.
