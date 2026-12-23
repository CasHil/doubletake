## Summary

Text behind a comment that never closes is now ignored, because GitHub hides it too. `SECURITY.md` says how to report a security problem privately. The test app looks its pages up in a map.

## Evidence

The same description, with `<!--` after criterion 1 and no `-->`:

```
before: [ 'Shown on GitHub', 'Hidden on GitHub' ]
after:  [ 'Shown on GitHub' ]
```

New policy, linked from the security page too:

> Please don't open a public issue for it. Report it privately on GitHub: [Report a vulnerability](https://github.com/CasHil/doubletake/security/advisories/new).

`pnpm run check` passes with 210 tests, one of them new.

## Merge Danger

**Door:** two-way

**Blast Radius:** descriptions with an unclosed comment
