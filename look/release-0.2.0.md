A check that matters can now stay in your repository as a Playwright test.

Start the app from the branch of the pull request, and run this with the number of the criterion:

```sh
npx @cashil/doubletake keep 1 --url http://localhost:3000
```

The test is only written after it passed three times in a row. With `--base-url` it also has to fail on the old version. [How it works](https://github.com/CasHil/doubletake/blob/v0.2.0/docs/pages/keep.md)

Nothing in your setup has to change: replace `v0.1.1` with `v0.2.0`, also in the review app if you use it.

[Get started](https://github.com/CasHil/doubletake/blob/v0.2.0/docs/pages/start.md) · [All changes](https://github.com/CasHil/doubletake/compare/v0.1.1...v0.2.0)
