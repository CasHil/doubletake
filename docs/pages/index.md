# See the before and after of every pull request

Doubletake plays the acceptance criteria of a pull request in a browser, once on the base
branch and once on the pull request, and films both takes. You watch the clips and approve
the change, or send it back, from your phone.

> This is an early version. Pages say so where something is unfinished or untested, and
> [what to trust](security.md) says what a pass does and doesn't protect you from.

## An example

The [demo app](https://github.com/CasHil/doubletake/tree/main/demo) lists teas. A pull
request adds a search field, and its description says what that should do:

```md
## Criteria

1. **Searching shows only the teas that match**
   Given /
   - When type "green" into "Search teas"
   - And press "Enter"
   - Then see "Sencha"
   - And not see "Assam"
```

<div class="takes">
<figure>
<figcaption>Before: there is no search field, so the criterion fails.</figcaption>
<picture><source media="(prefers-color-scheme: dark)" srcset="images/before-dark.png"><img src="images/before-light.png" width="390" height="480" alt="The tea list on the base branch, starting with Assam. There is no search field."></picture>
</figure>
<figure>
<figcaption>After: only the green teas are left, so it holds.</figcaption>
<picture><source media="(prefers-color-scheme: dark)" srcset="images/after-dark.png"><img src="images/after-light.png" width="390" height="480" alt="The tea list on the pull request, with green typed into the search field. It shows Sencha and Dragon Well."></picture>
</figure>
</div>

The criterion fails before and holds after, so it passes. These are stills of the demo app,
not a recording. For real clips, see [the demos on six open-source apps](demos.md).

## From criterion to merge

1. You, or your coding agent, write up to three [criteria](criteria.md) in the description
   of the pull request.
2. A GitHub Action plays each one on the base branch and on the pull request.
3. It works out a [verdict](verdicts.md) and comments on the pull request with the clips.
4. You approve the pull request in [the review app](review.md), or send it back with a reason.

The review app is optional, because the clips are also in the comment.

## When it fits

Doubletake needs a repository on GitHub with a web app that runs at a URL, or that a command
can start. The app can be in any language. The review app runs on Cloudflare, in your own
account, and not on other hosts.

It shows
whether a change does what was asked. It doesn't replace your tests or a code review, and
it can't show a change that nobody sees in a browser.
