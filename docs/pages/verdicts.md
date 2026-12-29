# What a green tick means

Each criterion is played twice: the before take runs on the base branch, and the after take on the
pull request. A green tick means that the steps **failed before the change and worked after it**.

These clips are recordings of [the demo app](https://github.com/CasHil/doubletake/tree/main/demo),
a restaurant bill.

## Pass: it's new, and it works

The pull request adds a way to split the bill.

<figure class="takes">
<figcaption><b>Before.</b> You can't split the bill, so the steps fail.</figcaption>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="../images/clip-split-still.webp"><img src="../images/clip-split.webp" width="1040" height="1904" loading="lazy" alt="Before: A bill of €80, with no way to split it. The clip ends on: Nothing on the page says &quot;How many people?&quot;. After: Someone types 4 and clicks Split the bill, and the page says €20 each. The clip ends on a tick."></picture>
<figcaption><b>After.</b> It says "€20 each", so the steps work.</figcaption>
</figure>

## Fail: it doesn't work yet

The same change, with a mistake: it multiplies €80 by 4 instead of dividing it.

<figure class="takes">
<figcaption><b>Before.</b> You can't split the bill, so the steps fail.</figcaption>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="../images/clip-broken-still.webp"><img src="../images/clip-broken.webp" width="1280" height="1972" loading="lazy" alt="Before: A bill of €80, with no way to split it. The clip ends on: Nothing on the page says &quot;How many people?&quot;. After: Someone types 4 and clicks Split the bill, and the page says €320 each. The clip ends on: &quot;€20 each&quot; isn't on the page."></picture>
<figcaption><b>After.</b> It says "€320 each", so the steps still fail.</figcaption>
</figure>

## Fail: it proves nothing

This pull request adds a tip of 10%, and its criterion looks for "Tip". The old bill already said
"Tip not included", so both clips end on a tick. That can't show that the change works.

<figure class="takes">
<figcaption><b>Before.</b> The bill already says "Tip not included".</figcaption>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="../images/clip-same-still.webp"><img src="../images/clip-same.webp" width="1040" height="1904" loading="lazy" alt="Before: A bill of €80 that says: Tip not included. The clip ends on a tick. After: The bill with a tip of €8 and a total of €88. The clip ends on a tick."></picture>
<figcaption><b>After.</b> The tip is there, but the steps would work without it.</figcaption>
</figure>

Looking for "€88", the new total, fixes it. For something that has to keep working, write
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
