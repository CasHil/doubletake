# Doubletake

See the before and after of every pull request, and approve it from your phone.

A pull request lists up to three acceptance criteria. Doubletake plays each one in a
browser twice, on the base branch and on the pull request, and films both takes. A
criterion passes only when it **fails on the base branch and holds on the pull request**,
so a passing clip always shows this change.

![The review app: a pull request with what to check before merging, the clips before and after, and the pull requests that aren't ready yet](docs/images/review.gif)

*The review app, with sample pull requests. Try it with `pnpm install` and
`pnpm run review:demo`: it needs no accounts.*

## Is it safe to merge?

Nobody can promise that, and Doubletake doesn't. It shows what is known about the exact
commit you are about to merge:

- **Does it do what was asked?** Each criterion, before and after.
- **Did anything else change?** The pages you list, compared on both branches.
- **What needs a closer look?** Logins, payments, the database, dependencies, deleted tests.
- **What wasn't checked?** It says so, and unchecked never counts as a pass.

> **Doubletake protects you from mistakes, not from someone who means harm.** Anyone who
> can push to the repository can fake a pass. Read [what to trust](docs/pages/security.md)
> before you rely on it.

## Will it work for you?

Doubletake has two parts. You can use the first one without the second.

| | Clips on every pull request | The review app |
| --- | --- | --- |
| **Is** | A GitHub Action that comments with the clips | A page for your phone and computer, to merge or send back |
| **Runs on** | GitHub Actions, on a Linux runner | Cloudflare, in your own account. The free plan is enough, but asks for payment details |
| **Needs** | A web app that a command can start, or that already runs at a URL | The action, and a GitHub token |
| **Doesn't work with** | Pull requests from forks, GitLab, native apps | Other hosts, such as Vercel or Netlify |

Your app can be in **any language**, because Doubletake only looks at it in a browser. The
review app also points out changed dependencies. It knows the files of JavaScript and
TypeScript, Python, Ruby, PHP, Go, Rust, Java and Kotlin, .NET, Elixir, Swift and Dart.

## Add it to your repository

[Get started](docs/pages/start.md) has the workflow to copy: about five minutes of work.
[The review app](docs/pages/review.md) takes about twenty more.

## An example of a criterion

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
- [Verdicts](docs/pages/verdicts.md)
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
| `examples/` | The files to copy: one workflow for the review app, and one that has a coding agent fix a pull request you sent back |

## Licence

[MIT](LICENSE)
