# How verdicts work

Each criterion is played twice. The before take runs on the base branch, and the after
take runs on the pull request. Together they decide the verdict:

| Before | After | Verdict |
| --- | --- | --- |
| Fails | Holds | Pass |
| Holds | Holds | Fail, because it doesn't show this change |
| Any | Fails | Fail |
| Couldn't run | Holds | Unchecked |
| Any | Couldn't run | Unchecked |

A `kept` criterion has no before take. It passes when it holds on the pull request.

A take fails when a step can't be done, for example because the button to click isn't there.
That is what usually happens on the base branch, and also when you add a new page: its
address then shows "not found".

## Unchecked is never a pass

A take can't run when, for example, the app doesn't start, or when the criterion itself has
a mistake in it, such as an unknown step. That says nothing about the
change, so Doubletake calls it unchecked and gives the reason. It never counts as a pass.

## The whole pull request

- It fails when any criterion fails, or when the description has a problem, such as a
  missing `## Criteria` section or too many criteria.
- It is unchecked when nothing failed but at least one criterion is unchecked.
- It passes when every criterion passes, or when the section says `None:` with a reason. If
  you [compare pages](recorder.md), a `None:` also needs every one of them to look the same.

## What a pass doesn't tell you

A pass means that the text or picture was there after the steps, and wasn't there before.
It doesn't mean that the page looks right, which is why there are clips. Watch them.

The rules are in
[`format/results.ts`](https://github.com/CasHil/doubletake/blob/main/format/results.ts),
and the recorder and the review app both use that file.
