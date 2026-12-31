# Writing criteria

A criterion is something the person who asked for the change would check once it is
merged, written as steps in a browser. Write criteria before the code. They then say what
"done" means while there is still no diff, and they don't hold until the change exists.

They go under a `## Criteria` heading in the description of the pull request:

```md
## Criteria

1. **Splitting the bill shows what each person pays**
   Given /
   - When type "4" into "How many people?"
   - And click "Split the bill"
   - Then see "€20 each"
```

Each one has a number and a title, a `Given` line with the page to open, and at least one
step. The page is a path in your app, never another site. `When`, `Then`, `And` and `But` are
optional and only help you read it.

## The basics

### Page options

A page opens on a desktop screen, in light mode. For anything else, put options in brackets after the page and
a space, separated by commas. This one opens the prices on a phone, in Dutch:

```md
## Criteria

1. **The Dutch prices fit on a phone**
   Given /pricing (phone, nl)
   - When scroll to "Per maand"
   - Then see "Kies een abonnement"
```

When the path itself has brackets, put only the path in backticks:
``Given `/wiki/Tea_(drink)` (phone)``. Anything else on the line stops the criterion, and so does a
second `Given`.

- `phone` opens it on a phone screen.
- `dark` opens it in dark mode.
- A language code, such as `nl` or `pt-BR`, sets the language of the browser.
- `kept` marks behaviour that already works and has to keep working.

### Steps

| Step | What it does |
| --- | --- |
| `go to "/pricing"` | Opens another page. |
| `click "Copy"` | Clicks what says it. |
| `hover "Copy"` | Moves the mouse onto it. |
| `type "hello" into "Search"` | Types into the field with that label or placeholder. |
| `choose "Large" from "Size"` | Chooses from the drop-down with that label. |
| `drag "Anna" to "Paid"` | Drags what says it to another place, such as a card to another column. |
| `press "Enter"` | Presses a key, or keys together, such as `press "Control+K"`. |
| `scroll to "Contact"` | Scrolls it to the middle of the screen. |
| `see "Copied"` | Holds when a visitor can see the text on the page, or scroll to it. |
| `see picture "hero-dark"` | Holds when a picture with that in its file name is visible and has loaded. |
| `not see "Copied"` | Holds when the text is gone within 5 seconds, and stays away for a second. |
| `wait 1s` | Waits, for at most 5 seconds. |

That is enough for most criteria. [The steps in detail](#the-steps-in-detail) says what a step does when
a page has two things with the same name, or a field without a label.

When the page asks something in a pop-up of the browser itself, such as "Are you sure?", Doubletake
answers OK, and the clip says so.

Put the text in quotes. It may have quotes of its own, as in `click "Move to "Ready""`. There is no
step that runs code, so a criterion can only do what a visitor could.

### In one row or card

When a page has the same button or word in every row, end the step with `in` and a text that only the right
row or card has:

```md
## Criteria

1. **Settling up marks only that friend as paid**
   Given /friends
   - When click "Settle" in "Anna"
   - Then see "Paid" in "Anna"
   - And not see "Paid" in "Bob"
```

This works for `click`, `hover`, `type`, `choose`, `see` and `not see`. The clip draws a dashed line around the
row. [What counts as a row or card](#what-counts-as-a-row-or-card) says how Doubletake finds it.

### Disabled, selected or focused

End a `see` step with `disabled`, `selected` or `focused` when that is what changes:

```md
## Criteria

1. **You can't split a bill between nobody**
   Given /
   - When type "0" into "How many people?"
   - Then see "Split the bill" disabled
```

- `selected` is for a ticked checkbox or radio button, the open tab, the current page in a menu and the choice of a
  drop-down.
- With a row or card, the state comes first: `see "Pay" disabled in "Anna"`.
- To show that a button works again, `click` it. That step fails on a disabled button.

The step reads what the page tells the browser: `disabled`, `aria-disabled`, `checked`, `aria-selected`,
`aria-checked`, `aria-pressed`, `aria-current`, the choice of a `<select>` and the focus. It never goes by
a colour, so it fails on a button that only looks grey. When two things have the name and only one is disabled or selected,
the step fails too. Only one thing can have the focus, so `focused` holds when that one has the name. It doesn't look
inside frames.

## Rules for a good criterion

### Quote what is new

A criterion that already holds before the change doesn't show what is new, so it fails.
If you add a tip of €8 to a bill of €80, `see "€8"` proves nothing, because "€80" already has
those characters in it. `see "€88"` does.

Use `kept` for behaviour that the change could break. It only has to hold after the change, and
Doubletake still films both. When it holds in both, the [last pictures are
compared](recorder.md#see-what-else-changed), so a menu that looks different after a click shows up:

```md
## Criteria

1. **The bill still shows the total**
   Given / (kept)
   - Then see "€80"
```

### When only the look changes

Steps find text and pictures, not a colour, a size or a position. To show a button in another
colour, list its page under [`pages`](recorder.md#see-what-else-changed), and the comment shows
it before and after. In the description, write a `kept` criterion that brings the button into view.

### Criteria share their data

They play one after the other on the same app. What one adds or deletes, the next one finds. Use
other data in each, or [make it one criterion](apps.md#test-data).

### At most three

More than three criteria usually means two changes, so Doubletake asks you to split the
pull request. If it really is one change, add this line anywhere in the description:

```html
<!-- doubletake: allow-more -->
```

### Not sure how it should look yet

Give two or three versions to pick from, in place of the criteria. Build them all in the pull
request, each at its own address, and write one criterion for each under a `## Versions` heading:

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

Doubletake films them doing their steps at the same time, next to how the page is now, in one clip:
Now, A, B and C. The steps of version A are also played on the page as it is now. All
versions use the same screen, so all or none have `phone`.

Pick one [in the review app](review.md#pick-a-version), or answer with its letter wherever you see
the clip. Whoever builds it then takes out the others, and replaces `## Versions` with `## Criteria`. Until
then the check fails, so nobody merges three versions by accident.

### When nothing visible changes

Some changes have nothing to film, such as a new CI setting. Give the reason instead of a
list:

```md
## Criteria

None: this only changes how the tests run.
```

A description without a `## Criteria` heading fails, and so does an empty section. So do a second
`## Criteria` section, and `None:` next to a numbered list. An example in a comment or a code block
doesn't count as either.

### Mistakes that stop a criterion

Doubletake can't play a criterion that it can't read, so it stays unchecked. This one has
no `Given` line, and its text isn't in quotes:

```md wrong
## Criteria

1. **The menu opens**
   - When click Menu
   - Then see "Pricing"
```

This is the same criterion, corrected:

```md
## Criteria

1. **The menu opens**
   Given / (phone)
   - When click "Menu"
   - Then see "Pricing"
```

Each step says one thing. A step with words that Doubletake can't carry out, such as
`click "+" 3 times` or `see no "Error"`, also stops the criterion. It is never played
without them. The same goes for a line without a dash that starts like a step or has text in
quotes. Any other line is a note, and Doubletake skips it. Put an empty line between a step and
a note: a line directly below a step belongs to that step, as it does on GitHub.

If a coding agent writes your pull requests, give it the
[Doubletake skill](https://github.com/CasHil/doubletake/blob/main/skills/doubletake/SKILL.md),
which has these rules and more examples.

## The steps in detail

**`click`** takes a button or link with that `title` when nothing says the text. It passes over a
disabled button when another has the same name.

**`type`** replaces what is in the field.

- Part of the name is enough: with a "Search" button beside a field "Search orders", it types into the
  field, unless a plain text on the page says exactly "Search".
- It never presses a button or a link.
- Write a date as `2026-12-31` and a time as `14:30`.

**`choose`** starts with a drop-down whose whole label is that name.

- It also takes a drop-down right after a field with that label, when the drop-down has no name of its own,
  such as "days" behind a number.
- If it isn't a `<select>`, use `click` twice.

**`drag`** takes the card or row that says the first text, and lets go on what says the second.

- To a column: just below its heading. To another card or row: on that one.
- A heading goes before a card with the same text. When two cards say it, the step fails. Both have to fit on the
  screen together.
- It only moves the mouse. When nothing on the page listens to it, the step still holds, so end with what the drag
  changed: `see "Anna" in "Paid"`.
- On a page opened with `phone` it still drags with a mouse, so an app that only listens to touch doesn't notice.

**`press`** takes more than two keys too, such as `press "Control+Shift+K"`.

**`scroll to`** goes to a heading with that name before a link or a button.

**`see`** leaves the page where it is when all of the text is in view and the browser is sure that nothing
is over it. It isn't sure when the text is see-through (`opacity`), resized or filtered, or when another box
overlaps it: then the page scrolls, as it does when the text is covered.

**`see picture`** doesn't check whether a background picture has loaded.

### A label without a field

Some pages have a `<label>` that isn't tied to its field. `type` and `choose` then take the field right after that
label, or the one in the box right after it, when all of this is true:

- The label says the name and nothing more, apart from signs such as `*` or `:`.
- That box has one field and no label of its own. A checkbox, a radio button, a file or a button doesn't count as a field.
- The field has no name of its own: no other label, `aria-label`, `aria-labelledby` or `title`. A placeholder is fine.

Otherwise the step fails. Tie the label to its field, which helps your visitors too: a click on it then goes to the field.

### What counts as a row or card

- A row of a table, an item of a list, an `<article>`, or something with the role of one of these.
- Without those, a box with others like it beside or below it: the same tag, and about the same classes or the same
  parts. The smallest one counts, so a card goes before the column it is in, but a cell with only the name doesn't:
  then it is the whole line.

A text that is exactly the name goes before a longer one, so `in "Anna"` takes "Anna" before "Anna Smith". A menu only
counts when nothing else has the text.

The step fails, and says why, when two rows or cards have the text, when none does, or when it isn't clear where a row
ends. That also goes for `not see`. But when "Anna" is gone and "Anna Smith" or a menu with that text is left, it looks there:
take a text that nothing else has. Two cells that are built the same way
look like two cards, so watch where the clip draws the line. A web component that shows the name itself and gets the rest
from the page around it isn't clear either.

`see` and `not see` also read a frame inside the row. They don't look for a row inside a frame.

### Limits of `see`

**Which text matches**

- `see` and `not see` ignore capitals and match part of a word. So `not see "Reserve"` doesn't hold on a
  page that says "Reserved".
- They look at the whole page, so `not see "Webshop"` doesn't hold while a menu still says it. To look in one
  place, write [`in`](#in-one-row-or-card) and a text from that row or card.
- They don't look at the order. When you change how a list is sorted, they hold in any order, so watch
  the clip.

**Which text counts as seen**

- Text that has a place on the page and isn't at `opacity: 0`.
- Text behind something else, or hidden with a colour, a filter or a clip path alone, counts too.
- Text in a box of 1 pixel, only there for screen readers (such as `sr-only`), doesn't count.
- Text that only fades or slides in when you scroll to it counts, as long as it is one of the first five
  places with that text on the page, or in a frame.
- When a box cuts off a part of the text, such as "Company Webs…", neither `see` nor `not see` holds.
  In a text of several lines that ends in "…", the last letters just before the dots can still count.

**Which text a step can't read**

A visitor sees these, but a step doesn't. So `not see` holds while they are there. Watch the clip, or list
the page under [`pages`](recorder.md#see-what-else-changed).

- the choices of a closed drop-down
- text on a canvas or in a picture
- a date or time in a field, which the browser writes its own way
- text in a frame that only loads when you scroll to it
- a field that only fades in when you scroll to it
- most [text from a stylesheet](#text-from-a-stylesheet)

**Text in a field**

`not see` does look at what a form field shows, such as what is typed in it (not a password) or its
grey hint. `see` only looks at the text that is in a text area now, and in no other field.

### Text from a stylesheet

`see` and `not see` read text that a stylesheet adds with `content`, but only when all of this is true:

- It is text or an `attr()` in a `::before` or `::after`. A `::marker`, a picture and a `counter()` don't count.
- The element it belongs to has a box of its own, so no `display: contents`, and counts as seen by the rules above.
- The stylesheet doesn't move, clip, hide, filter, mask or colour the added text with a gradient. A badge in a
  corner is moved, so it doesn't count. Usual spacing is fine: less than 200 pixels, and for a negative margin
  less than 20, a negative `text-indent` less than 50 and a negative `letter-spacing` less than 5.
- No box cuts off the text of that element. If one does, `see` doesn't hold, and `not see` only finds what is added in
  front of a text that reads from the left, when that start is in sight.

They read no other text from a stylesheet, so `not see` holds while it is there.

### What no step can do

- **Attach a file.** Let the [setup script](recorder.md#logins-and-stored-settings) upload it.
- **Click or type inside a frame.** `see` and `not see` do look there.
- **Draw, resize or move a slider.** `drag` only takes something with a text to something else with a text. Prove such a
  change with what it leaves behind.
- **Choose between two things with the same name.** `click` takes the first one that a
  visitor can click. When nothing is called exactly "All", `click "All"` takes a longer name: one
  with "All" as a whole word, such as "Select all", before one with it inside a word, such as
  "Installed". When they are in different rows or cards, [say which one](#in-one-row-or-card). Otherwise give
  them different names for screen readers, which helps your visitors too.
