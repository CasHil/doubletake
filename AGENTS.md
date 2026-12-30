# Agent guidelines

`pnpm run check` runs what CI runs: types, lint, unused code and tests. Only CI also plays the
action itself, `action.yml` included, on the demo app. It does that for pull requests from this
repository, not from forks.

While you work, use `pnpm run check:touched`: types, lint and unused code, then only the tests that your
changes since `origin/main` reach, the smallest first and for at most a minute. It names the tests that
didn't finish and the changed files no test uses. CI runs every test on each pull request.

- **The parts only meet in `format/`.** `action/` writes `results.json` and `review/`
  reads it, both through the schema in `format/results.ts`. Neither imports the other.
  A change to the shape raises `FORMAT_VERSION`.
- **Unchecked is never a pass.** Anything that couldn't run says so, in the results, in
  the comment and in the app.
- **Nothing about one user in the code.** Repo names, hosts, accounts and languages come
  from settings.
- **Pull request text is untrusted.** Criteria are parsed into fixed steps, never run as
  code or put in a shell command.
- **TypeScript only**, no new JavaScript files, run by Node directly, without a build where
  possible.
- Pull requests stay under 400 changed lines, lockfiles aside.
- **Evidence shows the change** with pictures or real output, before and after. An agent that
  didn't write it tries out every pull request (`verify/prompt.md`) and fails it otherwise.
- **A change to the docs is filmed.** `.github/workflows/docs.yml` plays the `## Criteria` of the
  description on the docs before and after, and compares their pages. It leaves out a pull request that
  also changes `README.md`, `action/`, `demo/` or `review/app/`. The others need
  [criteria that Doubletake can play](docs/pages/criteria.md), or `None:` with the reason when every
  page stays the same. For a change in how something moves or looks, use `kept` steps that bring it
  into view.
- **Every demo follows the recorder.** `pnpm run film` films the demos again whose code changed, and
  `demo/film/film.test.ts` fails until you did. A new place that shows a clip links to the file on
  `main`, never to a commit, a tag or a copy. So don't rename a file in `docs/images`: other sites show it.
  The clips of the real apps are too large for `main`: the command commits them to your local branch
  `demo-clips`, and they are online after `git push origin demo-clips`. Without push access, say in the
  pull request that a maintainer has to film them.
- **A test has to notice when the code breaks.** Every week `.github/workflows/mutation.yml` breaks
  `format/`, `review/` and `verify/` in small ways. One issue shows the score per file and links to
  the run, whose `mutation-report` lists the breaks no test caught. It is a guide, not a full count:
  it only runs tests in `format/`, `review/` and `verify/` (not `action/`, `keep/`, `demo/`, `docs/`),
  leaves out `review/app/swipe.test.ts` and skips static breaks. Tests that run scripts in child
  processes (`review/cloudflare/deploy.test.ts`) can't see the break. Results are cached between runs,
  so a change to a helper that is neither broken nor a test can leave a score stale.
