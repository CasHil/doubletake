# Doubletake

Doubletake films what a pull request changes, so you can watch it before you merge.

The pull request below adds a search field to a tea shop. Doubletake plays the same steps in
a browser twice, first without the change and then with it:

| Before | After |
| --- | --- |
| ![The tea list without a search field. The clip ends on: Nothing on the page says "Search teas".](docs/images/search-before.gif) | ![Someone types green into the search field, and only the two green teas are left. The clip ends on a tick.](docs/images/search-after.gif) |

You, or your coding agent, write those steps in the description of the pull request:

```md
## Criteria

1. **Searching shows only the teas that match**
   Given /
   - When type "green" into "Search teas"
   - And press "Enter"
   - Then see "Sencha"
   - And not see "Assam"
```

Each numbered item is a criterion, and it passes only when it **fails before the change and
works after it**. If it already worked before, the clip says nothing about this pull request.

## Try it

Save this as `.github/workflows/doubletake.yml`, and change `build` and `start` to the
commands of your app:

```yaml
name: Doubletake

on:
  pull_request:
    types: [opened, synchronize, reopened, edited]

concurrency:
  group: doubletake-${{ github.event.pull_request.number }}
  cancel-in-progress: true

permissions:
  contents: write
  pull-requests: write

jobs:
  doubletake:
    if: github.event.pull_request.head.repo.full_name == github.repository
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/setup-node@v7
        with:
          node-version: 22
      - uses: CasHil/doubletake/action@v0.1.0
        with:
          build: npm ci && npm run build
          start: npm run preview -- --port "$PORT"
```

`contents: write` is there because the clips are saved on a branch of your repository.

Then open a pull request with a `## Criteria` heading like the one above. The clips arrive in
a comment, in one to two minutes for a small app. [Get started](docs/pages/start.md) explains
every line, and what to do when your app already runs at a URL or needs a login.

## Approve it from your phone

The clips in the comment are enough to work with. If you review a lot, there is also an app
that shows you one pull request at a time, when its checks are green and its clips are ready.
You merge it, or send it back with a reason.

![The review app: a pull request with what to check before merging, the clips before and after, and the pull requests that aren't ready yet](docs/images/review.gif)

To click around in it with sample pull requests, clone this repository and run
`pnpm install` and `pnpm run review:demo`. It needs no accounts.
[Setting it up for real](docs/pages/review.md) takes about twenty minutes.

The app also points out what needs a closer look, such as logins, payments, the database,
dependencies and deleted tests.

## Before you trust a green tick

A clip shows that something worked once, in Chromium. You still need your tests, and you
still need to read the code that matters. When Doubletake couldn't check something, it says
so, and unchecked never counts as a pass.

You can also [list your important pages](docs/pages/recorder.md). It compares them before and
after, so you see it when a pull request changes something nobody asked for.

> **Anyone who can push to the repository can fake a pass.** Read
> [what to trust](docs/pages/security.md) before you rely on it.

## Works with

| | Clips on every pull request | The review app |
| --- | --- | --- |
| **What it is** | A GitHub Action that comments with the clips | A page for your phone and computer, to merge or send back |
| **Runs on** | GitHub Actions, on a Linux runner | Cloudflare, in your own account. The free plan is enough, but asks for payment details |
| **Needs** | A web app that a command can start, or that already runs at a URL | The action, and a GitHub token |
| **Doesn't work with** | Pull requests from forks, GitLab, native apps | Other hosts, such as Vercel or Netlify |

Your app can be in any language, because Doubletake only looks at it in a browser.

## Documentation

- [Get started](docs/pages/start.md)
- [Writing criteria](docs/pages/criteria.md), with every step and option
- [The recorder](docs/pages/recorder.md): URLs, start commands and logins
- [The review app](docs/pages/review.md)
- [Verdicts](docs/pages/verdicts.md): when a criterion passes, fails or stays unchecked
- [Security and limits](docs/pages/security.md)
- [What changed in each version](CHANGELOG.md)

The tea shop is in [`demo/`](demo), the workflows to copy are in [`examples/`](examples), and
[`skills/doubletake`](skills/doubletake) teaches a coding agent to write criteria.

## Licence

[MIT](LICENSE)
