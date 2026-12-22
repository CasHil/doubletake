# Get started

You need a repository on GitHub with a web app in it. The app either runs at a URL for
every pull request, or starts with a command.

> These steps were tried word for word on a new Vite app in another, private repository. The
> examples name an exact [version](#versions), so nothing changes until you update it.

## 1. Add the workflow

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

- `edited` plays the criteria again when you change the description. Every run, also one you
  start again, plays the description as it is at that moment.
- `contents: write` is for the branch with the clips, and `pull-requests: write` is for the
  comment.
- The `if` line skips pull requests from forks, which are [not supported](security.md).
- You don't need a checkout step.

If your app already runs at a URL, or needs a login, see [the recorder](recorder.md).

## 2. Write the criteria

Put them in the description of a pull request:

```md
## Criteria

1. **The copy button confirms the copy**
   Given /
   - When click "Copy"
   - Then see "Copied"
```

[Writing criteria](criteria.md) has every step and option. To give each new description
the heading, add it to `.github/pull_request_template.md`.

## 3. Open the pull request

The action plays the criteria and comments with a verdict and both clips for each one. The
check fails unless [every criterion passes](verdicts.md). Expect one to two minutes for a
small app. To stop a pull request from
merging without that, make the check required in the settings of your repository.

## 4. Tell your coding agent

If an agent writes your pull requests, copy
[`skills/doubletake`](https://github.com/CasHil/doubletake/tree/main/skills/doubletake) to
the folder where it reads its skills. For Claude Code that is `.claude/skills/doubletake`.

## 5. See what else changed

Criteria show what the pull request was meant to do. List your most important pages in
`pages`, and Doubletake also shows [which of them look different](recorder.md).

After that you can set up [the review app](review.md), to approve from your phone.

## Versions

The version number says whether an update can break something:

| Version | What it means |
| --- | --- |
| 0.1.1 | Only fixes. Always safe to take. |
| 0.2.0 | Something new, or a change that can break your setup. The [changelog](https://github.com/CasHil/doubletake/blob/main/CHANGELOG.md) says which. |
| 1.0.0 | Comes when the settings, the way you write criteria and the results file have stayed the same for a while. |

There is no `v0` tag that moves along with new versions, so always name an exact one. Use the
same version for the action and the review app, because they share the results file.
