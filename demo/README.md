# Demo

`app/` is a restaurant bill, and the root of [its own public repository](https://github.com/cashil-dev/doubletake-demo).
`changes/` holds pull requests for it. The first line of each `description.md` is the title, and the
rest is the description.

| Change | Expected verdict | Why |
| --- | --- | --- |
| `split` | pass | Two criteria need the new field and button. The third is `kept`, so it only has to hold on the pull request. |
| `versions` | none yet | It asks which of three versions to build, so the check fails until someone picks one. |
| `tip` | fail | The change works, but its criterion looks for the tip of "€8", and the base branch already says "€80". |

`tip` passes once the criterion names what is new:

```md
## Criteria

1. **The bill has a tip of 10%**
   Given /
   - Then see "€88"
```

To make a pull request from a change, run this in a checkout of the demo repository, on a
new branch:

```sh
git apply ../doubletake/demo/changes/split/change.patch
```
