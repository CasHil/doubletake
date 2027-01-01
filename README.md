# Doubletake

**Watch a change work before you merge it.**

A GitHub Action that films your web app before and after a pull request, and puts one clip with
before next to after in a comment. Read [the documentation](https://doubletake.cashil.dev).

[![Checks](https://github.com/CasHil/doubletake/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/CasHil/doubletake/actions/workflows/ci.yml?query=branch%3Amain)
[![Release](https://img.shields.io/github/v/release/CasHil/doubletake)](https://github.com/CasHil/doubletake/releases/latest)
[![MIT licence](https://img.shields.io/github/license/CasHil/doubletake)](LICENSE)

<table>
<tr><th width="50%">Before</th><th width="50%">After</th></tr>
<tr><td colspan="2"><img src="https://raw.githubusercontent.com/CasHil/doubletake/main/docs/images/split.webp" width="880" alt="Before: A bill of €80, with no way to split it. After: Someone types 4 and clicks Split the bill, and the page says €20 each."></td></tr>
</table>

It plays the steps in the description of the pull request:

```md
## Criteria

1. **Splitting the bill shows what each person pays**
   Given /
   - When type "4" into "How many people?"
   - And click "Split the bill"
   - Then see "€20 each"
```

It passes only when the steps **hold after the change, and not before**. For something that
should keep working, write [`kept`](https://github.com/CasHil/doubletake/blob/v0.5.0/docs/pages/criteria.md#quote-what-is-new):
that only has to hold after the change.

See it on a small app: [a pull request that passes](https://github.com/cashil-dev/doubletake-demo/pull/1), and
[one that fails](https://github.com/cashil-dev/doubletake-demo/pull/2).
Or watch [clips of six open-source apps](https://github.com/CasHil/doubletake/blob/v0.5.0/docs/pages/demos.md).

## Quick start

Do you use a coding agent? Paste this:

```text
Set up Doubletake in this repository. Follow https://raw.githubusercontent.com/CasHil/doubletake/v0.5.0/docs/pages/start.md
```

Or do it yourself:

1. Save this as `.github/workflows/doubletake.yml`, with the `build` and `start` commands of
   your app. The app has to listen on the port in `$PORT`:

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
         - uses: CasHil/doubletake/action@v0.5.0
           with:
             build: npm ci && npm run build
             start: npm run preview -- --port "$PORT"
   ```

2. If an agent writes your pull requests, give it the skill for writing criteria. This works for
   Claude Code, Codex, Cursor, GitHub Copilot and [others](https://github.com/vercel-labs/skills/blob/main/docs/agents.md):

   ```sh
   npx skills add CasHil/doubletake#v0.5.0
   ```

3. Open a pull request with that, and see your first clip. Quote a text from your home page
   in the description. `kept` means that it already worked:

   ```md
   ## Criteria

   1. **The home page opens**
      Given / (kept)
      - Then see "Welcome"
   ```

From then on, describe what each pull request changes with
[steps like the ones at the top](https://github.com/CasHil/doubletake/blob/v0.5.0/docs/pages/criteria.md#steps). The clips take a minute or two.

## Good to know

- It works with any web app on GitHub that starts with a command or
  [already runs at a URL](https://github.com/CasHil/doubletake/blob/v0.5.0/docs/pages/recorder.md#use-an-app-that-already-runs), also
  [behind a login](https://github.com/CasHil/doubletake/blob/v0.5.0/docs/pages/recorder.md#logins-and-stored-settings).
- There is no Doubletake server. It runs on your GitHub Actions runner, and the clips stay in your
  repository.
- It skips pull requests from forks.
- It's free in public repositories. Private ones use your GitHub Actions minutes.
- Anyone who can push to your repository can fake a pass. Read
  [what to trust](https://github.com/CasHil/doubletake/blob/v0.5.0/docs/pages/security.md).

## On your own computer

The npm package plays your criteria before you push, makes demo videos of your app, and turns a
criterion into a Playwright test.

[To try a change](https://github.com/CasHil/doubletake/blob/v0.5.0/docs/pages/try.md), put the criteria in a
file outside your repository. It plays them on your files as they are now, with the settings from
your workflow, and says where the clips are:

```sh
npx @cashil/doubletake try --body /tmp/pr.md
```

[To make a demo video](https://github.com/CasHil/doubletake/blob/v0.5.0/docs/pages/video.md), write down what
you want to show. It films the steps in your running app, and cuts long waits:

```sh
npx @cashil/doubletake video --body demo.md --app http://localhost:3000
```

[To keep a criterion as a test](https://github.com/CasHil/doubletake/blob/v0.5.0/docs/pages/keep.md),
start your app from the branch of the pull request, and name the number of the criterion:

```sh
npx @cashil/doubletake to-playwright --check 1 --app http://localhost:3000
```

## Review on your phone

There is also an optional app that shows the pull requests that are ready, one at a time. You
merge one, or send it back with a reason. Not sure how something should look? Let your agent make
[two or three versions](https://github.com/CasHil/doubletake/blob/v0.5.0/docs/pages/criteria.md#not-sure-how-it-should-look-yet),
and pick one with a tap. You host it [on your own Cloudflare
account](https://github.com/CasHil/doubletake/blob/v0.5.0/docs/pages/review.md).

<p align="center">
  <img width="390" alt="The review app on a phone: someone opens a pull request, sees the page before and after with a filter for green chairs, and merges it" src="https://raw.githubusercontent.com/CasHil/doubletake/main/docs/images/review-phone.webp">
</p>

## Documentation

Read it at [doubletake.cashil.dev](https://doubletake.cashil.dev), or here for this version:

[Get started](https://github.com/CasHil/doubletake/blob/v0.5.0/docs/pages/start.md) · [Criteria](https://github.com/CasHil/doubletake/blob/v0.5.0/docs/pages/criteria.md) ·
[Settings](https://github.com/CasHil/doubletake/blob/v0.5.0/docs/pages/recorder.md) · [Try before you push](https://github.com/CasHil/doubletake/blob/v0.5.0/docs/pages/try.md) · [Demo video](https://github.com/CasHil/doubletake/blob/v0.5.0/docs/pages/video.md) · [Keep as a test](https://github.com/CasHil/doubletake/blob/v0.5.0/docs/pages/keep.md) · [Verdicts](https://github.com/CasHil/doubletake/blob/v0.5.0/docs/pages/verdicts.md) ·
[Security](https://github.com/CasHil/doubletake/blob/v0.5.0/docs/pages/security.md) · [Review app](https://github.com/CasHil/doubletake/blob/v0.5.0/docs/pages/review.md) ·
[Changelog](CHANGELOG.md) · [Report a security problem](SECURITY.md)

[MIT licence](LICENSE)
