# Demo

`app/` is a tea list, and the root of [its own public repository](https://github.com/cashil-dev/doubletake-demo).
`changes/` holds its two pull requests. The first line of each `description.md` is the title, and the
rest is the description.

| Change | Expected verdict | Why |
| --- | --- | --- |
| `search` | pass | Two criteria need the new search field. The third is `kept`, so it only has to hold on the pull request. |
| `brew-times` | fail | The change works, but its criterion looks for "3 minutes", and the introduction on the base branch already says that. |

`brew-times` passes once the criterion names what is new:

```md
## Criteria

1. **Dragon Well shows its brewing time**
   Given /
   - Then see "Brew for 3 minutes"
```

To make a pull request from a change, run this in a checkout of the demo repository, on a
new branch:

```sh
git apply ../doubletake/demo/changes/search/change.patch
```
