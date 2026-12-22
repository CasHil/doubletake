# Doubletake

See the before and after of every pull request, and approve it from your phone.

A pull request lists up to three acceptance criteria. Doubletake plays each one in a
browser twice, on the base branch and on the pull request, and films both takes. A
criterion passes only when it **fails on the base branch and holds on the pull request**,
so a passing clip always shows this change.

> In development. There is no release yet, and it hasn't run on a real pull request.

## What a criterion looks like

It goes in the description of the pull request:

```md
## Criteria

1. **The copy button confirms the copy**
   Given /
   - When click "Copy"
   - Then see "Copied"
```

## Documentation

- [Get started](docs/pages/start.md)
- [Writing criteria](docs/pages/criteria.md), with every step and option
- [The recorder](docs/pages/recorder.md): URLs, start commands and logins
- [The review app](docs/pages/review.md)
- [How verdicts work](docs/pages/verdicts.md)
- [Security and limits](docs/pages/security.md)

`pnpm run docs` builds these pages into a website in `docs/dist`.

## Parts

| Folder | What it is |
| --- | --- |
| `format/` | Reads criteria and defines `results.json`, the only thing the recorder and the review app share |
| `action/` | The recorder: a GitHub Action that films the takes and comments on the pull request |
| `review/` | The review app, to approve a pull request or send it back |
| `skills/` | Instructions for a coding agent on writing criteria |
| `demo/` | A small app with one pull request that passes and one that fails |
| `examples/` | A workflow that has a coding agent fix a pull request you sent back |

## Licence

[MIT](LICENSE)
