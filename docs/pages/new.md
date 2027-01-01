# What's new

The changes you notice, per version. The
[changelog](https://github.com/CasHil/doubletake/blob/main/CHANGELOG.md) has all of them.

## 0.5.0

**Before next to after, in one clip.**

- The comment has one clip, with before next to after. Both sides do each step at the same moment.
- The line under a clip fills while it plays. A step that fails turns red, with a cross.
- Click the line above a clip in the comment to fold the clip away.
- On a phone, the review app plays before and after at the same time. Pause freezes the clip there, and
  play goes on where it stopped.
- The review app plays a clip of each place that changed on a page, with the old words struck through and
  the new ones marked.
- Not sure how something should look? Write [two or three versions](criteria.md#not-sure-how-it-should-look-yet),
  watch them next to each other, and [pick one](review.md#pick-a-version) in the review app.
- [`npx @cashil/doubletake try`](try.md) plays your criteria on your own computer, before you push.
- [`npx @cashil/doubletake video`](video.md) films the steps you write as one MP4, for a presentation or a
  post. When your app changes, run it again.
- When something worked before your change and not after it, the comment says
  "Worked before this change, broken now".

**New steps.**

- `click "Remove" in "Anna"` looks in [one row or card](criteria.md#what-counts-as-a-row-or-card).
- `see "Send" disabled` checks a state, as do [`selected` and `focused`](criteria.md#disabled-selected-or-focused).
- `drag "Anna" to "Paid"` takes a card or row somewhere else.

**Fewer false alarms.**

- A page with a clock or an advertisement is compared [around that part](recorder.md#see-what-else-changed).
- A page gets time to stand still before its picture is taken, and a shade that nobody can tell apart doesn't count.
- `type` and `choose` also find [a field beside a label that isn't tied to it](criteria.md#a-label-without-a-field).
- `click` finds a button with only an icon by its `title`, and passes over a disabled one when another
  has the same name.

To update:

- Change the version you use from 0.4.0 to 0.5.0, in the review app and the action together. An older app can't
  read the results of this action.
- Then push to each open pull request, or edit its description, so it gets clips in the new place.
  Clips no longer sit on a branch, so cloning your repository doesn't download them. They are
  [deleted 90 days after the pull request closes](recorder.md#the-files-it-leaves-behind).
- Remove the input `branch` and the setting `clipsBranch` if you use them.
- If you copied `examples/send-back.yml`, copy it again, and give its token Pull requests: write.
- The [changelog](https://github.com/CasHil/doubletake/blob/main/CHANGELOG.md#050) says how to clear out the old
  branch `doubletake-clips`.
- Making a clip takes up to one and a half times as long as before.

## 0.4.0

**A green tick means more.**

- `see` no longer counts text that is cut off, stays invisible at `opacity: 0`, sits in a closed panel
  or waits beside the screen. [Some hidden text](criteria.md#limits-of-see) still counts.
- `see` and `not see` also look inside frames and at
  [some text that a stylesheet adds](criteria.md#text-from-a-stylesheet). `not see` looks at what a
  form field shows too.
- When a page changed in a way that none of your criteria cover, the comment says so.
- A step that Doubletake can't fully read stops with a reason. It used to play a shorter one,
  which could pass without checking what you wrote.
- Checks marked `kept` are filmed before and after the change too.
- The largest changes on a page come first, and the last caption of a failed clip is shorter.
- `press "Control+K"` sends a small k, as a keyboard does.
- In the review app, a double tap no longer merges the next pull request too.

To update:

- Change the version you use from 0.3.0 to 0.4.0. If you use the review app, update it before the action.
- The command `doubletake keep` is now [`doubletake to-playwright`](keep.md).
- Approvals in the review app that still wait to merge have to be given again.

## 0.3.0

**Clips you can read, and a review app that works like a story.**

- Clips are twice as sharp, and close in on the part of the page that matters.
- A real pointer shows what is clicked, and a ring marks what a step finds.
- When a page looks different, you see the words that changed and a close-up of each change.
- On a phone, the review app shows one proof at a time. Tap for the next one.

## 0.2.0

- `doubletake keep` turns a criterion into a Playwright test that stays in your repository.

## 0.1.1

- A clip always ends on its green or red caption, also on a busy machine.
- The red dot fades after a click, so it no longer covers the text that changed.

## 0.1.0

The first release, with the recorder, page comparison, the review app, and a skill that teaches a
coding agent to write criteria.
