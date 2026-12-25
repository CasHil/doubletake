# Turn a criterion into a Playwright test

Doubletake plays a criterion for one pull request. After the merge nothing plays it again.
For what may never break, such as paying or signing in, turn the criterion into a
[Playwright](https://playwright.dev) test. It stays in your repository and doesn't need
Doubletake.

## Make the test

Start the app from the branch of the pull request, and run this in that checkout:

```sh
npx @cashil/doubletake to-playwright
```

It lists the criteria of the pull request, and asks which one you want and where your app is
running:

```text
This pull request has 2 criteria:

  1. Searching shows only the teas that match
  2. The basket keeps its teas

Which one should become a Playwright test? 1
Where is your app running? (press Enter for http://localhost:3000)
```

A script or a coding agent can't answer questions, so it says both:

```sh
npx @cashil/doubletake to-playwright --criterion 1 --app-url http://localhost:3000
```

Version 0.3.0 only knows the older `keep 1 --url http://localhost:3000`, which still works.

For the search in the [example](https://github.com/CasHil/doubletake/tree/main/demo/changes/search) it writes
`tests/searching-shows-only-the-teas-that-match.spec.ts`:

```ts
import { expect, test } from '@playwright/test';

test('Searching shows only the teas that match', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Search teas').fill('green');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Sencha')).toBeVisible();
  await expect(page.getByText('Assam')).toBeHidden();
});
```

The test is only written after it passed three times in a row. If you also run the old
version of the app, pass its address as `--old-app-url`. The test then has to fail there.

## Options

| Option | What it is |
| --- | --- |
| `--criterion` | The number of the criterion, counted from the top of the list. |
| `--app-url` | Where your app is running, with the change in it. |
| `--old-app-url` | Where your app is running without the change. |
| `--pr` | The number of the pull request. By default the one of your branch. |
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
- **A background picture.** `see picture` only becomes a test for an `<img>`. For another
  picture you get a message, and no test.
