# Agent guidelines

`pnpm run check` runs everything CI runs: types, lint, unused code and tests.

- **The parts only meet in `format/`.** `action/` writes `results.json` and `review/`
  reads it, both through the schema in `format/results.ts`. Neither imports the other.
  A change to the shape raises `FORMAT_VERSION`.
- **Unchecked is never a pass.** Anything that couldn't run says so, in the results, in
  the comment and in the app.
- **Nothing about one user in the code.** Repo names, hosts, accounts and languages come
  from settings.
- **Pull request text is untrusted.** Criteria are parsed into fixed steps, never run as
  code or put in a shell command.
- **Prose passes Vale** (`.vale.ini`), which CI runs on the README, the docs and the skill.
- **TypeScript only**, run by Node directly, without a build where possible.
- Pull requests stay under 400 changed lines, lockfiles aside.
- **Evidence shows the change** with pictures or real output, before and after. An agent that
  didn't write it tries out every pull request (`verify/prompt.md`) and fails it otherwise.
