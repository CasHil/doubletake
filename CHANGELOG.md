# Changelog

A version such as 0.1.1 only has fixes. Until 1.0, a version such as 0.2.0 can also break
your setup, and its notes here say how. [More about versions](docs/pages/start.md#versions).

## 0.1.0

The first release.

- **The recorder**, a GitHub Action. It plays up to three acceptance criteria on the base
  branch and on the pull request, films both, and comments with a verdict. A criterion passes
  only when it fails before the change and holds after it.
- **Page comparison.** List the pages that matter, and it shows which ones look different.
- **The review app**, for your own Cloudflare account. It shows the pull requests you can
  decide on now, each with the clips and what to check before merging. Merge it, approve a
  stack, or send it back with a reason. It can send a notification when one is ready.
- **Proof without clips**, in the review app. Changed text shows as before and after, and you
  can let named checks count as proof for code without a screen.
- **A skill** that teaches a coding agent to write criteria.

What to know before you rely on it:

- Anyone who can push to the repository can fake a pass.
- It plays in Chromium only, works with GitHub only, and skips pull requests from forks.
- `examples/send-back.yml` and the files in `examples/review-app` haven't run on GitHub in
  exactly this form yet.
