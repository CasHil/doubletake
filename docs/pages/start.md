# Get started

You need a repository on GitHub with a web app in it. The app starts with a command, or
already [runs at a URL](recorder.md#use-an-app-that-already-runs) for every pull request.

## 1. Add the workflow

Save this as `.github/workflows/doubletake.yml`. On GitHub itself, choose Add file, Create new file,
and type that whole name. Change `build` and `start` to the
commands of your app. The app has to listen on the port in `PORT`. For Python, Ruby, plain HTML,
a monorepo, a database server, or a website with its own API, see [your kind of app](apps.md):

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

- `edited` plays the steps again when you change the description.
- `contents: write` is for storing the clips, and `pull-requests: write` is for
  the comment.
- The `if` line skips pull requests from forks, which are [not supported](security.md#pull-requests-from-forks-aren-t-supported).
- `node-version` is also the Node that builds your app. Use yours, from 22.18 up.
- You don't need a checkout step, unless another step reads your files, such as the one that
  [installs pnpm](apps.md#monorepos-and-pnpm). If you add one, set `persist-credentials: false`.

An app with [environment variables or a database](apps.md#environment-variables), or one with
[a login](recorder.md#logins-and-stored-settings), needs a few more settings.

## 2. Give your coding agent the skill

[The skill](https://github.com/CasHil/doubletake/blob/main/skills/doubletake/SKILL.md) is one file that teaches
your agent to write criteria before the code. Run this in your repository, whichever agent you use:

```sh
npx skills add CasHil/doubletake#v0.5.0
```

[That tool](https://github.com/vercel-labs/skills) finds the agents on your computer, or asks which ones you
use, and puts the file where they look for it. Commit the new files:

| Your agent | Where the file goes |
| --- | --- |
| Codex, Cursor, GitHub Copilot, Gemini CLI, OpenCode | `.agents/skills/doubletake` |
| Claude Code | `.claude/skills/doubletake`, a link to the folder above |
| Another one | Name it with `--agent`, such as `--agent windsurf` |

- If your `.gitignore` leaves out `.claude` or `.agents`, add the files with `git add -f`.
- An agent without skills can read the same file. Put this in its instructions, such as `AGENTS.md`:
  "Before you change something visible, read `.agents/skills/doubletake/SKILL.md`."
- If you write your pull requests yourself, skip this step and read [writing criteria](criteria.md).

## 3. Add a pull request template

The check fails when a description has no criteria. With this in
`.github/pull_request_template.md`, nobody forgets them:

```text
## Criteria

<!--
At most three things you can see in the app when this works, such as:

1. **The copy button confirms the copy**
   Given /
   - When click "Copy"
   - Then see "Copied"

If nothing visible changes, write why:

None: this only changes how the tests run.
-->
```

## 4. Open the first pull request

Put the files in a pull request, and quote a text from your home page in the description:

```md
## Criteria

1. **The home page opens**
   Given / (kept)
   - Then see "Welcome"
```

Doubletake answers with a comment, a clip with before next to after, and a green check. `kept` means that this already
held before the change, so it only has to hold after it. If your app doesn't start, the comment says so.

## 5. Show your first change

From now on, write what is new. This is how you normally use Doubletake: say that your app shows a bill, and a
pull request adds a way to split it. Its description then has:

```md
## Criteria

1. **Splitting the bill shows what each person pays**
   Given /
   - When type "4" into "How many people?"
   - And click "Split the bill"
   - Then see "€20 each"
```

Without `kept`, a criterion has to hold after the change, and not before. That shows that the pull request
made the difference. [Writing criteria](criteria.md) has all the steps. Expect one to two minutes for a small app.

Its comment looks like this:

<picture><source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="../images/comment-dark-still.webp"><source media="(prefers-reduced-motion: reduce)" srcset="../images/comment-light-still.webp"><source media="(prefers-color-scheme: dark)" srcset="../images/comment-dark.webp"><img src="../images/comment-light.webp" width="1524" height="1238" loading="lazy" alt="The comment: 1 of 1 criteria pass. Under it the steps, and a clip: before, a bill of €80 with no way to split it. After, someone types 4 and clicks Split the bill, and the page says €20 each."></picture>

## After that

- **Try a change before you push.** [One command](try.md) plays the criteria on your own computer.
- **Block merging without proof.** Make the `doubletake` check required in the branch rules of
  your repository.
- **Skip Dependabot.** Its descriptions have no criteria. Add
  `&& github.event.pull_request.user.login != 'dependabot[bot]'` to the `if` line.
- **See what else changed.** List your most important pages in
  [`pages`](recorder.md#see-what-else-changed), and the comment shows which ones look different.
- **Review on your phone.** Set up [the review app](review.md).

## Versions

Always name an exact version, because there is no `v0` tag that moves along. A version such as
0.1.1 only has fixes. One such as 0.2.0 can break your setup, and the
[changelog](https://github.com/CasHil/doubletake/blob/main/CHANGELOG.md) says how. Version 1.0.0
comes once the settings and the way you write criteria have stayed the same for a while.

Use the same version for the action and the review app, because they share the results file.
