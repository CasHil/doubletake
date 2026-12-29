# Security and limits

Found a security problem? [Report it privately](https://github.com/CasHil/doubletake/security/advisories/new).

## Your data

There is no Doubletake server. The action has no tracking, and no AI model.

- It runs on your own GitHub Actions runner. Your code, and the secrets you give the job, aren't
  sent to the makers of Doubletake.
- Clips, pictures and results stay in your own repository, and the comment goes on
  your pull request.
- Doubletake itself talks to GitHub and to your app. During the installation it also downloads
  packages from npm, a browser from Playwright, and ffmpeg and system packages from the package
  servers of the runner.
- Your app does what it always does. If it loads a font or sends statistics, it also does that
  while Doubletake films it.

The [review app](review.md) is optional and runs on your own Cloudflare account. Its proof and
the text of your pull requests then also pass through Cloudflare.

## A pass can be faked

**Anyone who can push to your repository can fake a pass.** Doubletake protects you from
mistakes, such as an agent that says a button works when it doesn't. It doesn't protect you
from a person, or an agent, that sets out to fool you. There are three ways to do it:

- **Change the clips.** Results and clips are files in your repository, without a
  signature. The review app believes what is there.
- **Change the app.** The clip after the change runs the code of the pull request, which can show the
  right text without doing the work.
- **Change the check.** A pull request can edit the workflow that runs Doubletake. The review
  app lists that under "Before you merge", as a change to checks and deploys.

What helps:

- Only give push access to people and agents you would also trust with the code.
- Make the check required on GitHub. Changing the clips afterwards is then not enough, because
  the check keeps the outcome of its own run.
- Keep your tests and your code review. A clip shows that something works once, not that it
  is built well.

## Pin the action to a commit

A tag such as `v0.4.0` can be moved to other code. The full hash of a commit can't, which is why
[GitHub advises it](https://docs.github.com/en/actions/reference/security/secure-use). Look up the
hash of the version:

```sh
git ls-remote https://github.com/CasHil/doubletake refs/tags/v0.4.0
```

Put it in your workflow, with the version behind it:

```yaml
- uses: CasHil/doubletake/action@<the full hash> # v0.4.0
```

That also fixes the versions of the npm packages and the browser. The system packages, such as
ffmpeg, are the newest ones of the runner.

## Pull requests from forks aren't supported

By default, GitHub gives a pull request from a fork a token that can only read, so Doubletake can't
publish its clips. Its code also shouldn't run next to your secrets. Doubletake refuses to
play it, and the workflow in [get started](start.md) skips it.

Don't work around this with `pull_request_target`. That event gives code from a stranger
access to your secrets.

## The text of a pull request is untrusted

Criteria are read into a fixed list of steps. They are never run as code and never become
part of a shell command. A page is always a path in your app, so a criterion can't open
another site directly. It can still click a link that leads to one. Text from the
description is escaped before it goes into the comment.

## The code of a pull request runs

With a `start` command, Doubletake runs the code of the pull request, just as your tests
do. Anyone who can push a branch can run code in that job.

- Only the steps that read the description and publish the clips get the GitHub token. The app and the setup
  script don't. That is a precaution and not a wall, because all steps share one machine.
- Anything you put in `env` on the job is readable for that code, including the password
  of a test account. Don't put production secrets there.

## Clips show what is on the screen

Clips are as visible as your repository. In a public repository, everyone can watch them.
Deleted clips can still open for a while for someone who has the link. Use an app with test
data, and an account made for tests.

## Private repositories pay for minutes

GitHub Actions is free for public repositories on standard runners. A private repository
uses the minutes of your plan. Every push and every edit of the description plays the
criteria again. With a `start` command, each run builds the app twice. To use fewer
minutes:

- Keep the `concurrency` lines, which stop a run when a newer one starts.
- Use the address of a preview that you deploy anyway.
- Leave `edited` out. A changed description then counts from the next push.
- Skip drafts, and play the criteria once you mark the pull request as ready.

To skip drafts, change these lines in `.github/workflows/doubletake.yml`:

```yaml
on:
  pull_request:
    types: [opened, synchronize, reopened, edited, ready_for_review]

jobs:
  doubletake:
    if: >-
      github.event.pull_request.head.repo.full_name == github.repository &&
      !github.event.pull_request.draft
```

Every push after that plays the criteria, unless you turn the pull request back into a draft.
GitHub counts a skipped check as passed, also when it is required. So after you mark a pull
request as ready, wait for the new run before you merge.

Playing two criteria on a new Vite app took about half a minute, builds included. Installing
the browser and ffmpeg comes before that. It usually takes about 25 seconds, but in one run a
slow download server made it four minutes.

In a private repository the clips in the comment only load for people who can read the
repository and are logged in to GitHub. They don't load in notification emails.

## Other limits

- It plays in Chromium only. `phone` is a small screen with touch in Chromium, not a real
  phone.
- Steps find text, labels and pictures. They can't check a colour, a size or a position.
- It works with GitHub only.
- What it plays after the change is the branch itself, not the result of merging it into the base.
