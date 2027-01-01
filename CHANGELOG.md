# Changelog

A version such as 0.1.1 only has fixes. Until 1.0, a version such as 0.2.0 can also break
your setup, and its notes here say how. [More about versions](docs/pages/start.md#versions).

## 0.5.0

Update the review app and the action together. Then push to each open pull request, or edit its
description, so it gets clips in the new place.

- **Breaking:** clips no longer sit on the branch `doubletake-clips`, which every clone downloaded. They now have [a place outside your branches](docs/pages/recorder.md#the-files-it-leaves-behind), and are deleted 90 days after their pull request closes. `keep-days` changes that number. The input `branch` and the setting `clipsBranch` are gone. To take the old branch out of new clones, and keep the pictures in old comments: `git fetch origin doubletake-clips && git push origin FETCH_HEAD:refs/doubletake/old :doubletake-clips`. To delete those clips later: `git push origin :refs/doubletake/old`.
- Not sure how something should look? Put [two or three versions](docs/pages/criteria.md#not-sure-how-it-should-look-yet) under `## Versions` in the description. They play the same steps at once, next to how the page is now, in the comment and in the review app. One tap in the app [picks one](docs/pages/review.md#pick-a-version) and tells whoever builds it.
- A link such as `https://review.example.com/#acme/shop/138` opens the review app on that pull request.
- A pull request that asks which version to build is in the review app although its check fails, and gives a notification. If you copied `examples/send-back.yml`, copy it again, and give its token Pull requests: write.
- [`npx @cashil/doubletake try`](docs/pages/try.md) plays the criteria on your own computer before you push, on your files as they are now. It compares them with where your branch began, with the settings from your workflow, and says where the clips are.
- The clips before and after are equally long, show the same part of the page, and do each step at the same moment. What a click does also shows at the same moment when the next step waits for it, and stays for at least two seconds. That doesn't work while something on the page keeps moving, or when the pointer covers all that changes. A side that is quicker waits, a side that can't do a step says so when the other side starts its next step, and a wait in which nothing moves lasts at most a second.
- The comment shows one clip with before next to after. The bar below has larger letters, says a step once while both sides do the same, and changes on both sides at the same moment. The line under the words fills while the clip plays, one part per step, so you see how far it is. When a side fails, the part of that step turns red with a cross, together with the words, and the steps it never did become a thin line. Two clips that load at different moments also play at different moments. In `results.json`, `both` names the two files of a criterion, `1-side-by-side.webp` and `1-stacked.webp`, and the clip of a single take is only there when the other take couldn't run.
- A click on the line above a clip in the comment folds the clip away. GitHub can't pause a clip, so this is how you stop it moving while you read.
- On a phone, the review app plays before and after at the same time, both in view. It used to play before first, and then moved a line across to after. Both are now halves of one clip, so they can't drift apart. Clips from an older action still show, each at its own pace.
- The review app plays a clip of a place that changed on a compared page, instead of two pictures, for at most 12 places in all pages together. The words that went are struck through and the new ones get a marker. A change without other words gets a frame. Without a clip, or with reduced motion, you still see the pictures. In `results.json`, `clip` names the file of such a place.
- In the review app on a phone, a short tap also counts while the phone is busy, such as with loading a clip. It used to count as holding, which does nothing.
- In the review app, a page that changed is no longer a proof of its own when a clip already shows that change. The clip gets a link such as "Same change on 12 pages" that opens the pictures.
- When you change or remove the `hostname` in the settings of the review app, the app moves at the next deploy: the login goes along, and the old address is free again. The setup used to make a second login, and leave the old address with the first.
- `type` and `choose` also find the field right after a label that isn't tied to it, when that field [has no name of its own](docs/pages/criteria.md#a-label-without-a-field). `choose` also finds a drop-down right after the field with that name, such as "days" behind a number. Both failed there.
- In the review app, Undo stays for its full four seconds when an earlier merge or send-back reports back in between. That message now shows above it.
- Pause in the review app now freezes the clips, and not only the move to the next proof. It is also there on a wide screen, on the whole screen and when you pick a version, and the clip goes on where it stopped. A browser without [`ImageDecoder`](https://developer.mozilla.org/docs/Web/API/ImageDecoder), such as Safari before 27.3, shows the first picture while paused and then starts the clip again. Pause is off again when you open the app.
- A quick tap in the review app shows the next proof on a busy phone too. It used to count as holding the screen when the phone was late to handle it.
- `see` leaves the page where it is when all of the text is already in view and the browser is sure that nothing is over it. Otherwise it scrolls, as before. It used to move the text to the middle, which could change what the page shows. It also holds for a message that goes while the clip points at it, but not for one that goes when the page scrolls to it, also when it is only hidden. `see picture` does the same.
- `scroll to` goes to a heading before a link or button with the same name, such as one in a table of contents that stays in view.
- `click` and `type` pass over a disabled button or field when another has the same name, and say that it is disabled when there is no other. `hover` still takes a disabled one.
- `click` and `hover` also find a button, link or other control by its `title` when nothing else says the name, such as a button with only an icon. A word in a label is clicked although another part of that label lies over it. A button or link inside a label is not: `click` fails when the label gets the click instead.
- A compared page with a clock, an advertisement or another part that looks different on every visit is no longer left out as a whole. Only [that part is](docs/pages/recorder.md#see-what-else-changed): the comment and the review app say so, and it is grey in the pictures of a page that looks different. When those parts take more than a tenth of the page, or change its length, the page is still unchecked.
- A compared page gets up to 5 seconds to stand still before its picture is taken. A chart that was still growing could make it unchecked, because it looked different on every visit.
- A compared page, or the end of a criterion, no longer counts as different, or as different on every visit, because of a handful of pixels in a shade that nobody can tell apart: at most 1,000 colour values, each at most 8 of 255 away. The browser doesn't draw every page exactly the same way twice.
- When a criterion holds before the change and not after it, the comment says "Worked before this change, broken now", followed by what went wrong. It used to say only what went wrong, as for something that never worked.
- A step can say in which row or card it looks: `click "Remove" in "Anna"`, `see "Paid" in "Anna"`. It also works for `not see`, `hover`, `type` and `choose`. The clip draws a dashed line around the row, and [the step fails](docs/pages/criteria.md#what-counts-as-a-row-or-card) when it isn't clear which row is meant. `see` could hold because another row said the text. `to-playwright` writes a test for such a step too.
- `see` can name a state: `see "Send" disabled`, `see "Notes" selected` or `see "Search" focused`. [It reads what the page tells the browser](docs/pages/criteria.md#disabled-selected-or-focused), not how it looks, and fails when the page doesn't tell. `to-playwright` writes a test for it.
- New step: `drag "Anna" to "Paid"` takes a card or row to a column, or to another card. [Where it lets go](docs/pages/criteria.md#the-steps-in-detail) is in the docs. The clip shows what the pointer holds. `to-playwright` writes a test for it.
- [`npx @cashil/doubletake video`](docs/pages/video.md) makes an MP4 of your app from written steps, for a presentation or a post, with the pointer and every click in view and long waits cut. `--titles` shows the title of each part. It shows only the app as it is now.

## 0.4.0

Update the review app first, then the action. An older app can't read the results of this
action.

- **Breaking:** `doubletake keep 1 --url http://localhost:3000` is now [`doubletake to-playwright --check 1 --app http://localhost:3000`](docs/pages/keep.md), and `--base-url` is `--old-app`. The name `keep` is gone.
- `see` and `not see` also look inside frames, and treat `...` and `…`, and straight and curly quotes, as the same. `not see` could hold while a frame showed the text.
- A long failure message in the caption under a clip of a phone gets three lines in smaller letters. It used to be cut off after two, often just before the cause.
- `not see` waits for the text to go, for at most 5 seconds, and for text that still has to load. It used to look once, so it could hold on a page that was still loading.
- A criterion is unchecked, no longer passed, when its page answers with an error such as 404 and no step sees anything there, also when a `not see` was on it and the page was left before any `see`, and when a step fails because the app stopped answering. `not see` is also unchecked on another site and after a request that the app never answered, or that was still open after 25 seconds. A stream of events doesn't count. `to-playwright` waits for open requests too before it writes a test. Such a test waits at most 3 seconds for the network and then 1 second before each `not see`.
- A step waits up to 30 seconds while the page still loads something, a click that opens a slow page included, or a field or button that is off or missing until then. It used to give up after 5, so a slow page on the base branch counted as proof that the change was new.
- A field, button or link is found by its whole name first: `type "Ann" into "Name"` takes "Name *" before "Username". Then come longer names that have it as whole words, such as "Full name", and then the rest. Plain text is found in the same order, and a longer name still goes before it, such as the button "Delete account" before the heading "Delete?", unless that text is exactly the name. Its dots and quotes may be typed either way, such as `...` for `…`.
- `not see` also looks at what a field shows, except a date or a time. It held while that text was there. For `see` and `not see`, a text area counts by what it holds now, no longer by what it started with.
- `click`, `hover` and `type` take what a visitor can click, not a button with the same name behind an open dialog or outside the screen. A covered button only gives way to another button or a link, never to a label or a text that says the same. When something covers it, the message says what. A test that `to-playwright` writes clicks the same one: with `.nth(1)` for the second, and with `force: true` where a click goes through a hint or a switch to its own field.
- A step starts over when the app opens another page while the step still looks for its button or field. It used to fail then.
- `type` never presses a button or a link to get to a field, nor a label that belongs to one. A field with the name in its label or placeholder, also as part of longer words, goes before such a button. Plain text that is exactly the name still goes before a field with a longer name. It can't tell for a closed web component or a box without a role. A criterion about a broken shortcut could pass because the step opened the search box itself.
- `see picture` no longer holds for a picture that didn't load, and it finds one that only loads when you scroll to it, also when its name is only in `srcset` or a `<source>`. With several pictures matching, one that loaded is enough. For a background picture it doesn't check whether it loaded.
- `see` no longer holds for text that its box cuts off, such as "Company Webs…" for "Company Website". `not see` does find it.
- `see` no longer holds for text that stays at `opacity: 0`, sits in a closed panel or waits beside the screen, nor for text in a box of 1 pixel, which is only there for screen readers. `not see` holds then. Text behind something else, or hidden with a colour, a filter or a clip path alone, still counts. Text that fades or slides in when you scroll to it does count.
- When `--check` or `--app` is missing or wrong, the message lists the checks of the pull request with their numbers, and shows a whole command.
- In the review app, checks that were all skipped no longer count as passed.
- Merging in the review app keeps the branch when another open pull request needs it.
- The review app merges only what you saw. When the description or the proof changed since then, it shows the pull request again. An approved pull request that still waits to merge comes back when its title or description changes, not for a new recording of the same change. Approvals that wait during this update have to be given again. It no longer shows an old clip after a new recording of the same commit.
- An approved pull request comes back when GitHub refuses to merge it, unless your review went through and another rule blocks the merge: then the approval stays. It used to disappear.
- The `send-back.yml` example also fixes pull requests in your other public repositories.
- A pull request that waits for your review also waits for checks outside GitHub Actions, such as CircleCI or Vercel. When GitHub only shows them after your review, a failing one stops the merge, and the app merges later when GitHub can't tell yet.
- When GitHub fails to answer for a pull request, the review app says so. The pull request used to disappear from the list without a word, and a merge said that it wasn't open any more.
- A comment with many changed pages leaves out the last pages, no longer the criteria, and counts them one by one. The line that says how many pages look different or are unchecked always stays.
- Doubletake reads past an example of a `## Criteria` section in a comment or a code block. It used to read the example, and not your criteria. So criteria that are themselves in a code block no longer play.
- A second `## Criteria` section is a problem, and so is `None:` next to a numbered list, `None:` with its example text still in it, or a code block or comment that is never closed and hides criteria. The first three could pass while your criteria weren't played. A lone `<!--` no longer hides the criteria up to the next comment, also when the list has no blank lines.
- A page of more than 16,000 pixels high is photographed in parts. The browser could leave the lower part white, so a change there looked the same.
- A `Given` line is a path with its options in brackets after a space, such as `Given /pricing (phone)`. Anything else on it now stops the criterion with a reason, and so does a second `Given`. Options that touched the path, as in `/pricing(phone)`, used to open the wrong page on a desktop screen, and `Given /pricing on a phone` was skipped. Put a path that has brackets of its own in backticks: ``Given `/wiki/Tea_(drink)` (phone)``. The same goes for a line of the `pages` input.
- A step with words that Doubletake can't carry out, such as `see no "Error"` or `click "+" 3 times`, stops its criterion with a reason. It used to play a shorter step, which could give a green tick for something that was never checked. So do a line without a dash that starts like a step or has text in quotes, and a step before the first number. A line directly below a step is now part of that step, so a note there needs an empty line above it.
- More ways to write criteria are read: quotes within the text of a step, such as `click "Move to "Ready""`, a step that starts with `But` or with a `+` as its dash, a dashed step with punctuation after its keyword, such as `- Then: see "Total"` (it used to be an unknown step), and a number in a bold line or a heading, such as `**2. On a phone**`. That number starts a criterion of its own, and counts for the limit of three.
- Two pages only look the same when their words are the same too, so a change inside a part that scrolls is no longer missed. Doubletake scrolls through a page and waits for what still loads before it takes the picture. Words that differ between two visits right after each other, such as a random number, don't count. A clock that shows minutes can still look like a change. A page that answers with an error on both branches is unchecked.
- A compared page that says "Loading...", in one of a few languages, gets 15 seconds to finish. It used to be photographed like that, so it could look the same while it wasn't, or different on every visit. When it still says so after that, it is unchecked. Any line of up to 40 characters that starts with "Loading" or "Please wait" and ends in dots counts, so a page where such a line always stays can no longer be compared.
- A page that sends the browser to another site, such as a company login, is unchecked: a compared page also when it only leaves after a while, and the `Given` page of a criterion or a `go to` step when it leaves while it opens. `to-playwright` stops there too, with `--app` and with `--old-app`, and writes no test. With `--setup` it opens both apps with the session of that script.
- Doubletake takes the pictures of the pages before it plays the criteria, so what a criterion adds no longer shows up as a changed page, unless both branches share a database that `build` doesn't empty.
- On a page with many changed places, the largest changes are shown first. It used to be the first ones from the top, so text that became unreadable further down could be missing from the close-ups.
- A `kept` criterion is filmed on the base branch too, so the comment shows it before and after. When it holds on both, the last pictures are compared, so a change in a menu or dialog that a step opened gets a close-up. The verdict stays the same. The base branch now also starts when all criteria are `kept`. `results.json` has version 4: update the review app before the action.
- When a `kept` criterion ends with a different picture, the review app shows close-ups of the changed places in a step of their own, and it says so when the end couldn't be compared. With `nothingToCompare` set to `hide`, such a pull request is no longer hidden.
- On a phone, a clip in the review app shrinks to the room that is left. A tall one used to cover its own Before and After buttons, and its caption was cut off.
- When every criterion passes but a page also looks different, and no new criterion has that page in its `Given` or a `go to` step, the headline says "but more looks different" and names the page. The same goes for a `kept` criterion that ends with a different picture. The review app names them with the facts of the pull request. The verdict and the check stay the same.
- `to-playwright` says which pull request it uses: the one of the branch you are on, unless you pass `--pr`. It also works where the GitHub CLI can only use REST, such as in some cloud sessions of coding agents.
- `press "Control+K"` sends a small k, as a keyboard does without Shift. It sent a capital, so a shortcut that works for a visitor could fail.
- When a `see`, `see picture` or `not see` fails, the last caption of the clip says what is on the page, such as: "Sold out" is on the page. It used to start with what was expected, which took two lines on a phone.
- In the review app, a double tap on Merge no longer merges the next pull request too, and Undo after it stops the merge. For a second after a decision, the Merge button does nothing; a swipe still works. A pull request that is just being merged can no longer be sent back.
- `see` and `not see` also read text that a stylesheet adds in a `::before` or `::after`, such as a label in front of a price. `not see` held while that text was there. It has to be in its usual place and not cut off by a box: the documentation lists [when it counts](docs/pages/criteria.md#text-from-a-stylesheet).

## 0.3.0

Move the action and the review app to this version together. An older app can't read the
results of this action.

**`not see` can pass while the text is on the page.**
It misses text that isn't plain text of the page itself, such as what is filled in in a form field or
its grey hint, the choices of a drop-down, a frame (`<iframe>`), a canvas or picture, and text that the
style sheet adds. Watch the clip for those.

- The pictures of the pages are taken next to each other, one per processor, so comparing them takes about a third of the time. A page whose two pictures differ gets a second try on its own. A page that fails to open doesn't.
- Clips are twice as sharp, with smooth motion and true colours. They are animated WebP pictures now, no longer GIFs.
- The npm page says what the package is for, and its pictures keep working after a release.
- The captions under a clip have a new look. A line at the bottom shows how far the steps are, and a tick or a cross draws itself in the last caption.
- A clip shows a real pointer, or a fingertip on a phone page. What a `see` step finds gets a ring around it that stays on the text while the page moves. It's drawn on top of the page, so Doubletake no longer changes the style of your page to point something out.
- The review app has a new look for proof. On a phone, pictures use the full width, and everything lines up on one edge. Red and green lines tie each picture to its side. A picture grows out of its place when you enlarge it.
- A clip of a desktop page opens on the window, and then closes in on the part that the steps touch, with the whole dialog or the start of the table row around it. It used to show the whole window, too small to read on a phone.
- A clip of a page that stands still starts at the first step. It could start with a picture from later on.
- When a step fails on a page that answered with an error, such as 404 or 403, Doubletake says so. When the app itself answers 404, it names the setting for an app under a path such as `/blog/`.
- When the browser refuses to take a picture, Doubletake asks again, for up to three seconds. One refusal could cost you the whole clip.
- A page that looks different now shows the words that changed and a close-up of each changed place, with an outline around the change. It used to show the whole page, too small to read. You can still open the whole page.
- The review app shows each page once, with a switch between phone, desktop and dark.
- The review app only shows a pull request that is ready for you or waits for its checks. One that fails, conflicts, was sent back or builds on another one is no longer in the app until that changes.
- A pull request in the review app shows its whole summary, and no longer its branches, unless it merges into another branch than the main one. It warns about newer commits on the main branch only when there are clips or pictures without them.
- `nothingToCompare` in the settings can also leave out a pull request where old and new look the same.
- The guide has [settings for more kinds of apps](docs/pages/apps.md), such as Java, Go, Rails and Django, and says what no step can do.
- `textProof` in the settings of the review app says which changed text you want to see, per repository.
- With `sendBack` set to `dispatch`, a pull request from a fork gets a comment instead. The workflow no longer starts for a pull request that got new commits since you saw it: that one comes back for another look.
- The review app shows more than 100 open pull requests, and no longer calls a changed text file readable when GitHub shows no lines for it. A renamed file without lines still counts as only renamed.
- The review app shows a pull request that only waits for your own review, and merging it there gives that review. That includes a review of yours that GitHub dismissed.
- When the checks are the proof, the review app says so once.
- When GitHub doesn't answer about the checks, the review app says that the pull request did not load. It could show "Checks passed" while one had failed.
- The review app sees a new Rust test inside a source file. It used to say that the pull request had no tests.
- On a phone, the review app shows one proof at a time. A tap on the right shows the next one, a tap on the left goes back. After the last proof comes the next pull request.
- On a phone, each proof moves on to the next one by itself, once its clips have played or you had time to read. Hold it to stay. It stops at the last proof, and it never merges anything. The pause button next to the progress bars turns this off. It's only there while something can move on.
- On a phone, a criterion shows one large clip. Before plays first, then a line moves across and after plays. Drag the line to compare the two.
- On a phone, the first page of a pull request shows a picture of the result under the summary, when there is room for it.
- On a phone, the next pull request shows under the one you swipe, and the button you swipe towards grows. After the last one, a page says what you approved and sent back.
- The review app has an icon of its own: before and after next to each other, as a pair of eyes.
- When the same text changed on several pages, such as a new link in the footer, the review app shows it once, and names the other pages. Tap one to see it there.
- The review app loads clips ahead, in the order you see them, so the next proof doesn't make you wait.
- When GitHub refuses a merge, the review app says why above the buttons of that pull request, with a link to it on GitHub. The message used to disappear.
- The review app uses far fewer of the 5,000 questions an hour that GitHub allows. With many open pull requests it could run out.
- When close-ups show every changed place of a page, the review app puts the text that changed behind a button. A close-up has one outline around changes that touch, no longer several on top of each other.
- `keep --out e2e` in a project without a Playwright config writes a config that looks in that folder. It looked in `tests`, so the new test never ran.
- When the app doesn't start in time, the message also points to the log for the reason.

## 0.2.0

- `doubletake keep 1` turns a criterion into [a Playwright test](docs/pages/keep.md) that stays in your repository.

## 0.1.1

- A clip always ends on its green or red caption. A busy machine could cut the film short before it.
- That green caption stays green on a pale page. It could turn grey.
- The red dot fades after a click, so it no longer covers the text that changed.

## 0.1.0

The first release.

- **The recorder**, a GitHub Action. It plays up to three acceptance criteria on the base
  branch and on the pull request, films both, and comments with a verdict. A criterion passes
  only when it fails before the change and holds after it.
- **Page comparison.** List the pages that matter, and it shows which ones look different.
- **The review app**, for your own Cloudflare account. It shows the pull requests you can
  decide on now, each with the clips and what to check before merging. Merge it, approve a
  stack, or send it back with a reason. It can send a notification when one is ready.
- **Proof without clips**, in the review app. Changed text shows as before and after, and you
  can let named checks count as proof for code without a screen.
- **A skill** that teaches a coding agent to write criteria.

What to know before you rely on it:

- Anyone who can push to the repository can fake a pass.
- It plays in Chromium only, works with GitHub only, and skips pull requests from forks.
- With `examples/send-back.yml`, Claude can change and add files, but not delete or rename them.
