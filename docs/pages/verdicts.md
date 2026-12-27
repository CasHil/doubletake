# What a green tick means

Each criterion is played twice: the before take runs on the base branch, and the after take on the
pull request. A green tick means that the steps **failed before the change and worked after it**.

These clips are recordings of [the demo app](https://github.com/CasHil/doubletake/tree/main/demo),
a list of teas.

## Pass: it's new, and it works

The pull request adds a search field.

<div class="takes">
<figure>
<figcaption><b>Before.</b> There is no search field, so the steps fail.</figcaption>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="../images/clip-before-still.webp"><img src="../images/clip-before.webp" width="1280" height="906" loading="lazy" alt="A list of teas without a search field. The clip ends on: Nothing on the page says &quot;Search teas&quot;."></picture>
</figure>
<figure>
<figcaption><b>After.</b> Only the green teas are left, so the steps work.</figcaption>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="../images/clip-after-still.webp"><img src="../images/clip-after.webp" width="1280" height="906" loading="lazy" alt="Someone types green into the search field, and Sencha and Dragon Well are left. The clip ends on a tick."></picture>
</figure>
</div>

## Fail: it doesn't work yet

The same search field, with a mistake: it looks for "green", and the list says "Green".

<div class="takes">
<figure>
<figcaption><b>Before.</b> There is no search field, so the steps fail.</figcaption>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="../images/clip-before-still.webp"><img src="../images/clip-before.webp" width="1280" height="906" loading="lazy" alt="A list of teas without a search field. The clip ends on: Nothing on the page says &quot;Search teas&quot;."></picture>
</figure>
<figure>
<figcaption><b>After.</b> The search finds nothing, so the steps still fail.</figcaption>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="../images/clip-broken-still.webp"><img src="../images/clip-broken.webp" width="1280" height="906" loading="lazy" alt="Someone types green into the search field, and the page says that no teas match. The clip ends on: Expected to see &quot;Sencha&quot;, but it isn't on the page."></picture>
</figure>
</div>

## Fail: it proves nothing

This pull request adds brewing times, and its criterion looks for "3 minutes". The introduction
already said that, so both clips end on a tick. That can't show that the change works.

<div class="takes">
<figure>
<figcaption><b>Before.</b> The introduction already says "3 minutes".</figcaption>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="../images/clip-same-before-still.webp"><img src="../images/clip-same-before.webp" width="1040" height="872" loading="lazy" alt="The list of teas without brewing times. Its introduction says: Most are ready in 3 minutes. The clip ends on a tick."></picture>
</figure>
<figure>
<figcaption><b>After.</b> The brewing times are there, but the steps don't look at them.</figcaption>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="../images/clip-same-after-still.webp"><img src="../images/clip-same-after.webp" width="1040" height="872" loading="lazy" alt="The list of teas, now with a brewing time for each. The clip ends on a tick."></picture>
</figure>
</div>

Looking for "Brew for 3 minutes" fixes it. For something that has to keep working, write
[`kept`](criteria.md#it-has-to-fail-on-the-base-branch): it passes when it works on the pull
request, and its before take is there to compare.

## Unchecked is never a pass

A take can't run when, for example, the app doesn't start, or when the criterion has a mistake in
it, such as an unknown step. That says nothing about the change, so Doubletake calls it unchecked
and gives the reason.

## All verdicts

| Before | After | Verdict |
| --- | --- | --- |
| Fails | Works | Pass |
| Works | Works | Fail, because it doesn't show this change |
| Any | Fails | Fail |
| Couldn't run | Works | Unchecked |
| Any | Couldn't run | Unchecked |

A take fails when a step can't be done, for example because the button to click isn't there.
That also happens before the change when you add a new page: its address then shows "not found".

## The whole pull request

- It fails when any criterion fails, or when the description has a problem, such as a
  missing `## Criteria` section or too many criteria.
- It is unchecked when nothing failed but at least one criterion is unchecked.
- It passes when every criterion passes, or when the section says `None:` with a reason. If
  you [compare pages](recorder.md), a `None:` also needs every one of them to look the same.

## The limits of a pass

A pass means that the text or picture was there after the steps, and wasn't there before.
It doesn't mean that the page looks right, which is why there are clips. Watch them.

The rules are in
[`format/results.ts`](https://github.com/CasHil/doubletake/blob/main/format/results.ts),
and the recorder and the review app both use that file.
