# All settings

The recorder is a GitHub Action. It opens your app in Chromium, plays the criteria on both
branches, and publishes the clips. It needs to know where to find the app.

## All inputs

These go under `with`. Most apps need only `build` and `start`.

| Input | What it is |
| --- | --- |
| `start` | [The command that starts the app](#start-the-app-with-a-command). Required, unless both addresses are set. |
| `build` | The command that installs and builds the app. |
| `working-directory` | The folder of the app. By default `.`. |
| `port` | The port the app listens on. By default `4173`. |
| `ready-path` | A path that answers with a 2xx status once the app is ready. With `setup`, 401 and 403 count too. By default `/`. |
| `build-timeout` | How many seconds `build` may take, for each branch. By default `600`. |
| `start-timeout` | How many seconds the app gets to be ready. By default `60`. |
| `base-url` | [The address where the base branch runs](#use-an-app-that-already-runs). |
| `pr-url` | The address where the pull request runs. |
| `setup` | [The path of the setup script](#logins-and-stored-settings), for an app with a login. |
| `pages` | [The pages to compare on both branches](#see-what-else-changed), one per line. By default none. |
| `keep-days` | How many days the clips stay after their pull request closes. By default `90`. |
| `token` | A token that can write contents and pull requests. By default, the token of the job. |

## Reach the app

### Start the app with a command

Doubletake checks out both branches. In each one it runs `build`, then `start`, and plays
the criteria once the app answers:

```yaml
- uses: CasHil/doubletake/action@v0.5.0
  with:
    working-directory: apps/web
    build: npm ci && npm run build
    start: npm run preview -- --port "$PORT"
```

The app has to listen on the port in `PORT`. The branches run one after the other, so they
can share a port, but they also share anything outside the checkout, such as a database.

### Use an app that already runs

If your hosting makes a preview of every pull request, give both addresses. Nothing is
built then:

```yaml
- uses: CasHil/doubletake/action@v0.5.0
  with:
    base-url: https://example.com
    pr-url: https://pr-${{ github.event.pull_request.number }}.example.com
```

- The base address has to run the base branch. If it runs something older or newer, the
  clip before the change shows that instead.
- Run the action after the preview is deployed, in the same workflow. Doubletake waits 30
  seconds for the address to answer, but it can't tell an old preview from a new one.
- Only the origin counts. A path in the address is ignored.

You can also combine them, for example `base-url` for production and `start` for the pull
request.

### Logins and stored settings

`setup` is the path of a TypeScript or JavaScript file in your repository that prepares the browser, such as
`.github/doubletake-setup.ts`. It works for an app in any language. Its default export runs
before filming, once for each branch and for each combination of `phone`, `dark` and language:

```ts
import type { Page } from 'playwright';

interface Setup {
  page: Page;
  origin: string;
}

export default async function setup({ page, origin }: Setup) {
  const { TEST_EMAIL = '', TEST_PASSWORD = '' } = process.env;
  await page.goto(`${origin}/login`);
  await page.getByLabel('Email').fill(TEST_EMAIL);
  await page.getByLabel('Password').fill(TEST_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForURL(`${origin}/account`);
}
```

Save the email address and the password on GitHub, under Settings, Secrets and variables, Actions. Then
add two things to [your workflow](start.md#1-add-the-workflow): `env` to the job, and `setup` to the
Doubletake step. The rest stays as it is:

```yaml
jobs:
  doubletake:
    env:
      TEST_EMAIL: ${{ secrets.TEST_EMAIL }}
      TEST_PASSWORD: ${{ secrets.TEST_PASSWORD }}
    steps:
      - uses: CasHil/doubletake/action@v0.5.0
        with:
          build: npm ci && npm run build
          start: npm run preview -- --port "$PORT"
          setup: .github/doubletake-setup.ts
```

Every criterion then starts with the cookies, `localStorage` and IndexedDB that the script left
behind. The login itself isn't filmed.

- Use a test account, because the clips show whatever that account sees.
- The script comes from the pull request, and also runs for the base branch.
- It also gets `context` and the `options` of the criterion.
- With an empty database, it can make the first account itself. It runs more than once, so let it
  look first whether that account is already there.
- An app with only a Google or company login has no form to fill in. Let the script get a session
  another way, such as a login for development, or a session that your seed script stores and that
  the script sets with `context.addCookies`.
- Every criterion then starts logged in. For one about the login page itself, let the first step log
  out.
- A password prompt of the browser itself, called basic auth, isn't supported. Turn it off for this
  job.
- It can import only Node's own modules and files next to it. The `import type` line above
  is fine, because Node removes it.

## What it films

### Before and after in one clip

Before and after play in one clip, so they start together and stay together. Each step starts at the
same moment on both sides, and so does its click, its key or the ring around a text. The side that is
done first waits for the other. A side that can't do a step keeps its last picture
until the end. It turns red and says why when the other side starts its next step. In the clip with both
sides next to each other, a step they both do is written once.

What a click does also shows at the same moment when the next step waits for it, even if one side took
longer or showed a loading picture first. That goes for a change on the button itself too, such as Add to
Added, unless the pointer or finger covers all of it, as on a small icon. It doesn't work while something on
the page keeps moving. A caption stays for at least 1.2 seconds before its step, what the step did for at
least two, and the result at the end for 3.5.

This only moves the pictures in time, after filming. What a step finds doesn't change. A wait in which
nothing moves is cut to a second, or to what the other side needs, so a clip doesn't show how long your app takes.
When one side can't run, the other has a clip of its own.

### Clips of a desktop page

On a desktop page, a clip opens on as much of the window as fits its shape. Then it closes in on
the part that the steps touch, so you can read it on a phone. When a step touches something in a
dialog, the clip shows the whole dialog, and in a table it includes the first cell of that row. The clip before the change shows the same place, also when the step can't be done there.
When the steps are far apart, the clip shows more of the page.

You get the whole window in the cases where a close-up could hide something:

- a step can't be done after the change
- that place was empty before the change
- what the last step finds isn't on the screen
- a step is `not see`, or the last step isn't `see` or `see picture`

A phone page is always shown whole.

### See what else changed

Criteria show what the pull request was meant to do. To see what it changed besides that,
list the pages that matter most:

```yaml
- uses: CasHil/doubletake/action@v0.5.0
  with:
    build: npm ci && npm run build
    start: npm run preview -- --port "$PORT"
    pages: |
      /
      /pricing
      /pricing (phone, dark)
```

Doubletake opens each page on both branches, scrolls through it (again and again while it says
that it is loading), and compares the whole page and its words, without the words that differ
between two visits right after each other.
For a page that looks different, you see:

- the words that changed
- a close-up of each place that changed, before and after, with an outline around the change
- a link to the whole page

The review app plays a clip instead of a close-up: the words that went are struck through, the new ones
get a marker, and a change without other words gets a frame. Doubletake makes at most 12 clips in
total, for all pages together. These places keep their two pictures:

- all other places, after those 12
- on a page with a part that looks different on every visit
- on a page whose change the clip of a criterion already shows
- on a page that is wider in one of the two branches, and past 4000 pixels to the right

When something new pushes the rest of the page down, only the new part counts. A place that moved
by just a pixel is left out when something else changed too. A place with a handful of pixels in a
shade nobody can tell apart is left out too, unless the page has nothing but such places and they
add up to more than a handful: the browser doesn't draw every page exactly the same way twice. Up
to 12 places get a close-up: first the one with the largest difference in colour and size, then
the one nearest the top, then the rest from large to small. The comment shows the first 3 and says
how many more there are.

- When every criterion passes, but a page looks different and no new criterion covers it, the
  headline of the comment says "but more looks different" and names it. A new criterion covers the
  page of its `Given` and those of its `go to` steps, not a page it reaches with a click.
- The headline also names a `kept` criterion that ends with a different picture, unless a new
  criterion covers the page that the `kept` one opened last, with its `Given` or a `go to` step.
- A difference is for you to judge, so it doesn't fail the check. The exception is a
  description that says `None:`, because then every page has to look the same, in all its parts.
- Every page is opened twice on each branch. Each time, Doubletake waits up to 5 seconds for the page to
  stand still, such as for a chart that still grows. When the two pictures differ, the page gets one more
  try on its own. A part that still looks different on every visit, such as a clock or an advertisement,
  isn't compared, and the comment says so. The rest is. When the rest looks different, the part is grey
  in the pictures. A page that looks the same has no pictures. When those parts take more than a tenth of
  the page, or change its length, the whole page is unchecked. A part that is sometimes the same twice,
  such as a clock that shows minutes, or a random tip can look like a change.
- A page is also unchecked when it fails to open, sends the browser to another site, such as a company
  login, or answers with an error on both branches.
- A page that still says it is loading after 15 seconds is unchecked too. It says so with a line that
  is only "Loading", or one of up to 40 characters that starts with "Loading" or "Please wait" and
  ends in dots, such as "Loading, please wait...", also in a few other languages. So a page with a
  fixed line like "Please wait for our next sale..." can't be compared.
- Up to 20 pages. It opens a page but doesn't click anything on it.

To see what changed after a click, such as in an open menu, write a [`kept`
criterion](criteria.md#quote-what-is-new) that opens it. When a criterion holds before
and after the change, Doubletake also compares the window at its end, and shows each place that changed
with two pictures, not with a clip. That doesn't change the verdict either. An end that keeps moving isn't compared, and
the comment says so. A picture that only moved by a pixel doesn't count,
because the browser doesn't draw every letter the same way each time.

## After a run

### The files it leaves behind

- **The clips.** They are animated WebP pictures without sound, in your own repository. Each
  criterion has two: before next to after for the comment, at most 1760 pixels wide, and before above
  after for the review app, at most 1280 pixels wide.
- **Where they are.** Not on a branch, but on a ref for each pull request, such as
  `refs/doubletake/pr-12`, so cloning or pulling your code doesn't download them. The folder in it,
  such as `pr-12/3f9c2ab`, is named after the commit and also holds `results.json`. For [versions to pick from](criteria.md#not-sure-how-it-should-look-yet) it
  holds one clip and `versions.json` instead.
- **How long they stay.** A new recording replaces the one before. When a pull request has been closed
  for 90 days, or for your `keep-days`, the next run of Doubletake on any pull request deletes its
  clips. Its comment then shows no pictures.
- **One comment.** Doubletake updates it on every run. A click on the line above a clip hides it,
  because GitHub has no way to pause one.

### When a criterion can't be played

These make a criterion [unchecked](verdicts.md):

- The build fails, the app isn't ready in time, or the setup script fails.
- A page answers with a server error, stays empty or sends the browser to another site.
- The page answers with an error such as 404, and no step sees anything there.
- The app stops answering during the steps.
- Playing it before or after the change takes over two minutes.
- After a `click`, the page still loads after 30 seconds.
- During a `not see`, a request is still open after 25 seconds.
- A step never gets to act, because the app keeps opening other pages.

The comment says which, and the log of the job has the details.
