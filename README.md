# Doubletake

See the before and after of every pull request, and approve it from your phone.

A pull request lists up to three acceptance criteria. Doubletake plays each one in a
browser twice, on the base branch and on the pull request, and films both takes. A
criterion passes only when it **fails on the base branch and holds on the pull
request**, so a passing clip always shows this change.

> In development. The format below works. The recorder and the review app are being built.

## Criteria

They go in the pull request description:

```md
## Criteria

1. **The copy button confirms the copy**
   Given /
   - When click "Copy"
   - Then see "Copied"
```

`Given` is a path in your app. Options go in brackets: `phone`, `dark`, a language such
as `nl` or `pt-BR`, and `kept` for behaviour that already works and must keep working.
`None: <why>` replaces the list when nothing a visitor sees changes.

| Step | Does |
| --- | --- |
| `go to "/pricing"` | opens another page |
| `click "Copy"` | clicks what says it |
| `hover "Copy"` | moves the mouse onto it |
| `type "hello" into "Search"` | types into the field with that label |
| `press "Enter"` | presses a key |
| `scroll to "Contact"` | scrolls it into view |
| `see "Copied"` | holds when the text is on the page |
| `see picture "hero-dark"` | holds when a visible picture has that in its file name |
| `not see "Copied"` | holds when the text isn't there |
| `wait 1s` | waits, at most 5 seconds |

## Verdicts

| Before | After | Verdict |
| --- | --- | --- |
| fails | holds | pass |
| holds | holds | fail: it doesn't show this change |
| any | fails | fail |
| couldn't run | holds | unchecked, never a pass |
| any | couldn't run | unchecked, never a pass |

A `kept` criterion skips the before take.

## Parts

| Folder | Does |
| --- | --- |
| `format/` | Reads criteria and defines `results.json`, the only thing the recorder and the review app share |
| `action/` | Records the takes and comments on the pull request (planned) |
| `review/` | The phone app to approve or send back (planned) |

## Licence

[MIT](LICENSE)
