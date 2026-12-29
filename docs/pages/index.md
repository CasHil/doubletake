# See the before and after of every pull request

Doubletake is a GitHub Action. It plays the steps in your pull request in a real browser, before
the change and after it, and puts one clip with before next to after in a comment.

<p class="actions"><a href="start.md">Get started</a> <a href="demos.md">See it on real apps</a></p>

<figure class="takes">
<figcaption><b>Before.</b> There is no search field yet, so the steps fail.</figcaption>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="../images/clip-search-still.webp"><img src="../images/clip-search.webp" width="1280" height="1812" alt="Before: A list of teas without a search field. The clip ends on: Nothing on the page says &quot;Search teas&quot;. After: Someone types green into the search field, and Sencha and Dragon Well are left. The clip ends on a tick."></picture>
<figcaption><b>After.</b> Only the green teas are left, so they work.</figcaption>
</figure>

## You write what should work

The clips above come from these lines in the description of a pull request. You write them, or
your coding agent does:

```md
## Criteria

1. **Searching shows only the teas that match**
   Given /
   - When type "green" into "Search teas"
   - And press "Enter"
   - Then see "Sencha"
   - And not see "Assam"
```

## A green tick has to be earned

A criterion passes only when it **fails before the change and works after it**. A check that was
already true proves nothing about your change, so it fails. When something couldn't run, Doubletake
says so, and never calls it a pass. [What a green tick means](verdicts.md)

## Then you decide

This is the comment that Doubletake puts under the pull request:

<picture><source media="(prefers-color-scheme: dark)" srcset="../images/comment-dark.webp"><img src="../images/comment-light.webp" width="1524" height="1048" loading="lazy" alt="The comment: 1 of 1 criteria pass. Under it the steps, and a clip with the page without a search field next to the page with one."></picture>

Watch the clip, and merge the pull request or ask for a change. You can also do that from your phone, with [the review app](review.md) on your own Cloudflare account.

## When it fits

- Your code is on GitHub, and your web app starts with a command or already runs at a URL. It can
  be in [any language](apps.md).
- You want to see whether a change does what was asked. It doesn't replace your tests or a code
  review, and it can't show a change that nobody sees in a browser.
- There is no Doubletake server. It runs on your own GitHub Actions, and it's free and
  [open source](https://github.com/CasHil/doubletake).

This is still an early version. Read [what to trust](security.md) before you rely on it.
