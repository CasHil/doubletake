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
`--check` or `--app` it lists the checks of the pull request with their numbers.

For splitting the bill in the [example](https://github.com/CasHil/doubletake/tree/main/demo/changes/split) it writes
`tests/splitting-the-bill-shows-what-each-person-pays.spec.ts`:

```ts
import { expect, test } from '@playwright/test';

test('Splitting the bill shows what each person pays', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('How many people?').fill('4');
  await page.getByRole('button', { name: 'Split the bill' }).click();
  await expect(page.getByText('€20 each')).toBeVisible();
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
- **A row or card without a name of its own.** A step with [`in`](criteria.md#in-one-row-or-card) becomes a test when
  the row has a role, such as in a table or a list, or a class, and Playwright can tell it from the others by that text.
  Otherwise it gives a message, and no test. So does a `not see` with `in` when the page had a frame
  at any time while the test was made.
- **A `drag`.** Its test needs `@playwright/test` 1.57 or newer. An older one ignores the `steps` in it and moves the
  mouse in one go, which some boards miss.
- **Text in a frame.** `see` for text inside a frame gives a message, and no test. A test for
  `not see` without `in` looks inside frames when the page had one while the test was made. It then also
  counts text in a hidden frame. It misses a frame that only shows when something is broken.
- **Text that is there but not in sight.** Playwright counts text beside the screen, at `opacity: 0`, in a
  closed panel with `overflow: hidden` or in a box of 1 pixel as visible, so a test for `not see` fails there.
- **A background picture.** `see picture` only becomes a test for an `<img>`. For another
  picture you get a message, and no test.
