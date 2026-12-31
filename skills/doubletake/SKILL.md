---
name: doubletake
description: Write the "## Criteria" section of a pull request, or the "## Versions" to pick a design from, which Doubletake plays in a browser on the base branch and on the pull request. Use it before writing code for a change that somebody can see in a web app, when opening or editing a pull request in a repository that uses Doubletake, and when a criterion failed or came back unchecked.
---

# Writing criteria

Doubletake plays each criterion on the base branch and on the pull request, films both
takes, and shows them to a reviewer. A criterion passes only when it **fails on the base
branch and holds on the pull request**.

## Before you write code

1. Read back what the person asked for. Write down what they would open and look at to see
   that it is done, in the words they used.
2. Turn that into one to three criteria. One criterion is one behaviour, in as few steps as
   possible.
3. For each one, check that it fails now: find the quoted text in the code or open the page.
   If it is already there, choose text that is new.
4. Put the criteria in the description of the pull request, then write the code. If the
   request changes, change the criteria first.

Don't write criteria from your diff. They then describe what you built, not what was asked.
If you can't tell what the person would check, ask them.

## Example

The request was: "People don't notice that the copy button worked. And can the price list
be in Dutch too? Someone sent me a screenshot from their phone and it was all English."

```md
## Criteria

1. **The copy button confirms the copy**
   Given /
   - When click "Copy link"
   - Then see "Copied"

2. **The price list is in Dutch on a Dutch phone**
   Given /pricing (phone, nl)
   - Then see "Per maand"
   - And not see "Per month"
```

## Format

- The heading is exactly `## Criteria`.
- Each criterion has a number, a title, one `Given` line and at least one step.
- `Given` takes a path in the app that starts with one `/`, never a full URL, and no other words. Put a path that has brackets in backticks: ``Given `/wiki/Tea_(drink)` (phone)``.
- Options go in brackets after the path, separated by commas: `phone`, `dark`, `kept`, and
  a language such as `nl` or `pt-BR`. The default is a desktop screen in light mode.
- A step starts with `-`. `When`, `Then`, `And` and `But` in front of it are optional.
- Text goes in double quotes, and each step says one thing. A line directly below a step is
  part of that step, so leave an empty line before a note.

## Steps

These are all the steps. Don't invent others.

| Step | Does |
| --- | --- |
| `go to "/pricing"` | Opens another page. |
| `click "Copy"` | Clicks the button, link, field or text that says it. |
| `hover "Copy"` | Moves the mouse onto it. |
| `type "hello" into "Search"` | Types into the field with that label or placeholder, over what is in it. Write a date as `2026-12-31` and a time as `14:30`. |
| `choose "Large" from "Size"` | Chooses from a drop-down. If it isn't a `<select>`, use `click` twice. |
| `drag "Anna" to "Paid"` | Drags a card or row to a column, or to another card. Follow it with `see "Anna" in "Paid"`: the drag itself also holds when nothing listens. |
| `press "Enter"` | Presses a key. |
| `scroll to "Contact"` | Scrolls it into view. |
| `see "Copied"` | Holds when a visitor can see the text, also in a frame, or once they scroll to it. Text behind something else counts too. |
| `see picture "hero-dark"` | Holds when a picture with that in its file name is visible and has loaded. For a background picture it doesn't check whether it loaded. |
| `not see "Copied"` | Holds when the text is gone within 5 seconds, and stays away for a second. Unchecked on another site, or when the app doesn't answer. |
| `wait 1s` | Waits, for at most 5 seconds. |

When several rows or cards have the same button or word, end `click`, `hover`, `type`, `choose`, `see` or
`not see` with `in` and a text that only the right one has: `click "Remove" in "Anna"`, `see "Paid" in "Anna"`.
Without it, `see "Paid"` also holds when the wrong row says it. The step fails when two rows have that text.

`see` can end with a state: `see "Send" disabled`, `see "Notes" selected` (a checkbox, tab, menu item or choice), or
`see "Search" focused`. It reads HTML and ARIA, not a colour or a class. There is no `enabled`: `click` it instead.

A pop-up of the browser itself, such as `confirm()`, is answered with OK.

`see` waits a few seconds for the text by itself, so `wait` is rarely needed. It ignores
capitals and matches part of a longer text: `see "Copied"` also holds on "Not copied".

## When to use `kept`

Add `kept` when the change could break something that already works, and the person would
want to see that it still does. Doubletake films both branches and shows what looks different at the
end, so bring what could break into view, such as an open menu. Don't use it to
rescue a criterion that already holds: that criterion doesn't show your change.

```md
## Criteria

1. **Splitting the bill shows what each person pays**
   Given /
   - When type "4" into "How many people?"
   - And click "Split the bill"
   - Then see "€20 each"

2. **The bill still shows the total**
   Given / (kept)
   - Then see "€80"
```

## When to use `None:`

Use it only when nothing a visitor sees or does changes, such as a CI setting or a
refactoring. Say why in one line. A refactoring that could break a page deserves a `kept`
criterion instead.

```md
## Criteria

None: this only changes how the tests run.
```

## When there is a look to choose

For a new look, or one that was sent back, build two or three clearly different versions, each at its
own address, and let the person pick. Small visual changes come as one version. Write one
criterion for each version, with `## Versions` in place of `## Criteria`:

```md
## Versions

1. Type it
   Given /?variant=a (phone)
   - When type "4" into "How many people?"
   - And click "Split the bill"
   - Then see "€20 each"

2. Tap a number
   Given /?variant=b (phone)
   - When click "4"
   - Then see "€20"
```

- They all play at once, next to how the page is now. Let each do the same task, all with
  `phone` or all without.
- The check fails until someone picks. That is meant to happen: don't fix it, ask which one they want.
  A letter in the chat, such as "B, with the header from C", is an answer. Don't ask for a tap as well.
- After the pick, build that version properly, delete the others and what switched between them, and replace
  `## Versions` with `## Criteria` for the one that stays.

## Mistakes and fixes

### It already holds on the base branch

The bill was €80 and gets a tip of €8. The page already says "€80", so this proves nothing:

```md
## Criteria

1. **The bill has a tip of 10%**
   Given /
   - Then see "€8"
```

Quote enough to match only what is new:

```md
## Criteria

1. **The bill has a tip of 10%**
   Given /
   - Then see "€88"
```

### It has a step that doesn't exist, or text without quotes

```md wrong
## Criteria

1. **The menu opens on a phone**
   Given / (phone)
   - When tap the menu
   - Then the menu is visible
```

Use a step from the list, and look for something the open menu shows:

```md
## Criteria

1. **The menu opens on a phone**
   Given / (phone)
   - When click "Menu"
   - Then see "Opening hours"
```

### It opens a full URL

```md wrong
## Criteria

1. **The price list has a yearly plan**
   Given https://example.com/pricing
   - Then see "Per year"
```

```md
## Criteria

1. **The price list has a yearly plan**
   Given /pricing
   - Then see "Per year"
```

### It can't see the change

Steps find text and pictures. They can't see a colour, a size or a position. Open the page
where the change shows and check a text that proves you are in the right state, for example
in dark mode with the menu open. If that text is on the base branch too, the criterion needs
`kept`. Say in the title what the reviewer should look at.

```md
## Criteria

1. **The menu is readable in dark mode: look at the contrast of the links**
   Given / (dark, phone, kept)
   - When click "Menu"
   - Then see "Opening hours"
```

### It only says what is gone

`not see` also holds on a page that shows the wrong thing. Put a `see` before it, for text that
has to be there.

### There are four or more

That is usually two changes, so split the pull request. If it really is one change, put
`<!-- doubletake: allow-more -->` in the description.

## Before you push

Play the criteria on your files as they are now. Nothing has to be committed. Put them in a file
outside the repository, with the heading `## Criteria`:

```sh
npx @cashil/doubletake try --body /tmp/pr.md
```

It needs version 0.5.0 or newer, ffmpeg and Playwright's browser. An older version prints how to use
`to-playwright` instead. When every criterion
passes, open the clips and look at them. Then push. If it can't run here, push and wait for the
check. Say that you didn't try it.

## After the run

- **Fail, "Already holds on the base branch":** quote what is new.
- **Fail on the pull request:** the clip shows the step where it stopped. Fix the code, or
  fix the criterion if it doesn't match what was asked. Never weaken it to make it pass.
- **Unchecked:** a take couldn't run, for example because the app didn't start. It is not a
  pass. Fix the cause and run it again.
