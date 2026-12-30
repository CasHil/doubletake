# What a green tick means

Doubletake plays each criterion twice: on your app before the change, and after it. When every step
can be done and finds what it looks for, the criterion holds. A green tick means that it
**holds after the change, and not before**.

These clips are recordings of [the demo app](https://github.com/CasHil/doubletake/tree/main/demo),
a restaurant bill.

## Pass: it holds only after the change

The pull request adds a way to split the bill.

<figure class="takes">
<figcaption><b>Before.</b> You can't split the bill, so this doesn't hold.</figcaption>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="../images/clip-split-still.webp"><img src="../images/clip-split.webp" width="1040" height="2084" loading="lazy" alt="Before: A bill of €80, with no way to split it. The clip ends on: Nothing on the page says &quot;How many people?&quot;. After: Someone types 4 and clicks Split the bill, and the page says €20 each. The clip ends on a tick."></picture>
<figcaption><b>After.</b> It says "€20 each", so it holds.</figcaption>
</figure>

## Fail: it doesn't hold after the change

The same change, with a mistake: it multiplies €80 by 4 instead of dividing it.

<figure class="takes">
<figcaption><b>Before.</b> You can't split the bill, so this doesn't hold.</figcaption>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="../images/clip-broken-still.webp"><img src="../images/clip-broken.webp" width="1040" height="2084" loading="lazy" alt="Before: A bill of €80, with no way to split it. The clip ends on: Nothing on the page says &quot;How many people?&quot;. After: Someone types 4 and clicks Split the bill, and the page says €320 each. The clip ends on: &quot;€20 each&quot; isn't on the page."></picture>
<figcaption><b>After.</b> It says "€320 each", so it still doesn't hold.</figcaption>
</figure>

## Fail: it already held before the change

This pull request adds a tip of 10% to the bill of €80, and its criterion looks for that "€8". The
old page already said "€80", so both clips end on a tick. That says nothing about the change.

<figure class="takes">
<figcaption><b>Before.</b> The "€8" is already there, in "€80".</figcaption>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="../images/clip-same-still.webp"><img src="../images/clip-same.webp" width="1040" height="1604" loading="lazy" alt="Before: A bill of €80. The clip ends on a tick. After: A bill of €88 that says €8 tip included. The clip ends on a tick."></picture>
<figcaption><b>After.</b> The tip is there, but the criterion would hold without it.</figcaption>
</figure>

Looking for "€88", the new total, fixes it. For something that has to keep working, write
[`kept`](criteria.md#quote-what-is-new): it passes when it holds after the
change, and the clip before the change is there to compare.

## Unchecked is never a pass

Sometimes a criterion can't be played, for example because the app doesn't start, or because it has a mistake in
it, such as an unknown step. That says nothing about the change, so Doubletake calls it unchecked
and gives the reason.

## All verdicts

| Before | After | Verdict |
| --- | --- | --- |
| Doesn't hold | Holds | Pass |
| Holds | Holds | Fail, because it doesn't show this change |
| Any | Doesn't hold | Fail |
| Couldn't be played | Holds | Unchecked |
| Any | Couldn't be played | Unchecked |

A criterion doesn't hold when a step can't be done, for example because the button to click isn't there.
That also happens before the change when you add a new page: its address then shows "not found".

When a criterion holds before the change and not after it, the reason starts with "Worked before this
change, broken now". So you see at once that the pull request broke it.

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
