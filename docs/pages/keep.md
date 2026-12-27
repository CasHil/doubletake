# Turn a criterion into a Playwright test

Doubletake plays a criterion for one pull request. After the merge nothing plays it again.
For what may never break, such as paying or signing in, turn the criterion into a
[Playwright](https://playwright.dev) test. It stays in your repository and doesn't need
Doubletake.

## Make the test

Start the app from the branch of the pull request, and run this in that checkout. `--check` is
the number of the criterion:

```sh
npx @cashil/doubletake to-playwright --check 1 --app http://localhost:3000
```

It uses the pull request of the branch you are on, and says which one that is. Without
`--check` or `--app` it lists the checks of the pull request with their numbers. In
version 0.3.0 the command is still `keep 1 --url http://localhost:3000`.

For the search in the [example](https://github.com/CasHil/doubletake/tree/main/demo/changes/search) it writes
`tests/searching-shows-only-the-teas-that-match.spec.ts`:

```ts
import { expect, test } from '@playwright/test';

test('Searching shows only the teas that match', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Search teas').fill('green');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Sencha')).toBeVisible();
  await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => undefined);
  await page.waitForTimeout(1000);
  await expect(page.getByText('Assam')).toBeHidden();
});
```

The test is only written after it passed three times in a row. If you also run the old
version of the app, pass its address as `--old-app`. The test then has to fail there.

## Options

| Option | What it is |
| --- | --- |
| `--check` | The number of the criterion. |
| `--app` | Where your app is running, with the change in it. |
| `--old-app` | Where your app is running without the change. |
| `--pr` | The number of the pull request. By default the one of the branch you are on. |
| `--body` | A file with the description, instead of `--pr`. |
| `--setup` | The [setup script](recorder.md#logins-and-stored-settings), if you have one. The test imports it. |
| `--out` | The folder for the test. By default the `testDir` of your Playwright config. |

It reads the pull request with the [GitHub CLI](https://cli.github.com), and it needs Node
22.18 or newer and Chrome.

## Left to you

- **Which criteria to keep.** Most only matter once, and browser tests are slow.
- **Running the tests.** Install `@playwright/test`, start the app, and add both to your CI.
  Without a Playwright config you get a small one.
- **Test data.** The test finds what was there when you made it.
- **A `wait`.** It becomes `waitForTimeout`. Look for something to wait for instead.
- **Text in a field, or from a stylesheet.** The test for a `not see` doesn't look there. The one
  exception is the text that a text area started with, as long as it is still there. A `see` for text
  that a stylesheet adds, or that was typed in a text area, gives a message, and no test.
- **Text in a frame.** `see` for text inside a frame gives a message, and no test. A test for
  `not see` looks inside frames when the page had one while the test was made. It then also
  counts text in a hidden frame. It misses a frame that only shows when something is broken.
- **Text that is there but not in sight.** Playwright counts text beside the screen, at `opacity: 0`, in a
  closed panel with `overflow: hidden` or in a box of 1 pixel as visible, so a test for `not see` fails there.
- **A background picture.** `see picture` only becomes a test for an `<img>`. For another
  picture you get a message, and no test.
