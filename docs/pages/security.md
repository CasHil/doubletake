# Security and limits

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

- Only the step that publishes the clips gets the GitHub token. The app and the setup
  script don't. That is a precaution and not a wall, because all steps share one machine.
- Anything you put in `env` on the job is readable for that code, including the password
  of a test account. Don't put production secrets there.

## Clips show what is on the screen

Clips are as visible as your repository. In a public repository, everyone can watch them.
Deleting a clip from the branch doesn't remove it from the history. Use an app with test
data, and an account made for tests.

## Private repositories pay for minutes

GitHub Actions is free for public repositories on standard runners. A private repository
uses the minutes of your plan. Every push and every edit of the description plays the
criteria again. With a `start` command, each run builds the app twice. To use fewer
minutes:

- Keep the `concurrency` lines, which stop a run when a newer one starts.
- Use the address of a preview that you deploy anyway.
- Leave `edited` out. A changed description then counts from the next push.

There are no measurements yet of how long a typical run takes, and Doubletake hasn't been
tried in a private repository. The clips in the comment may not load there.

## Other limits

- It plays in Chromium only. `phone` is a small screen with touch in Chromium, not a real
  phone.
- Steps find text, labels and pictures. They can't check a colour, a size or a position.
- It works with GitHub only.
- The after take runs the branch itself, not the result of merging it into the base.
