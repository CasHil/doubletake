Doubletake plays a criterion once, for one pull request. Some behaviour is worth checking on every later change too, such as paying, signing in or saving. The steps are already written, so Doubletake can turn that criterion into a [Playwright](https://playwright.dev) test that stays in the repository.

## The command

```sh
doubletake keep 1 --pr 42 --url http://localhost:3000
```

It reads criterion 1 from the description of pull request 42, plays it on the app at `--url`, and writes one test file. A criterion that doesn't hold there writes nothing and says why.

It plays the criterion because a step such as `click "Copy"` can mean a button, a link, a label or plain text. The test then names the one that was found.

## What comes out

For the tea shop in [`demo/`](https://github.com/CasHil/doubletake/tree/main/demo/changes/search):

```md
1. **Searching shows only the teas that match**
   Given /
   - When type "green" into "Search teas"
   - And press "Enter"
   - Then see "Sencha"
   - And not see "Assam"
```

`tests/searching-shows-only-the-teas-that-match.spec.ts`:

```ts
import { expect, test } from '@playwright/test';

test('Searching shows only the teas that match', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Search teas', { exact: true }).fill('green');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Sencha').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText('Assam').filter({ visible: true })).toHaveCount(0);
});
```

Written by hand and tried with Playwright 1.63: it fails on the demo app without the search and passes with it.

## Given, options and setup

- **`Given /pricing`** becomes `page.goto('/pricing')`. The address comes from `baseURL` in the user's Playwright config.
- **`phone`, `dark` and a language** become `test.use({ … })` with the same screen, colours and locale as the clip.
- **`kept`** changes nothing in the test. The file says that this criterion was never seen to fail.
- **A `setup` script** is imported and called in `test.beforeEach`, with the same `page`, `context`, `origin` and `options`. It isn't copied, so a change to the login is made in one place.
- **`wait`** becomes `page.waitForTimeout`, with a comment that asks for something better to wait for.
- **`see picture`** has no Playwright counterpart, so it needs a small helper in the file.

## What it leaves to the user

- Which criteria to keep. Most only matter once, so nothing is kept by itself.
- Installing Playwright, starting the app and running the tests in CI.
- Test data, and cleaning up what a test creates.
- The file, once it's written. Doubletake never changes it again.

## To decide

- How people get the command. Doubletake is only a GitHub Action now.
- Whether a comment on the pull request should offer the command for a criterion that passed.
