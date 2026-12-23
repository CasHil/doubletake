## Summary

`SECURITY.md` says how to report a security problem privately, and the security page links to it. Comments in a description are now removed by one shared function, and the test app checks that a page exists. Both work as before.

## Evidence

New policy:

> Please don't open a public issue for it. Report it privately on GitHub: [Report a vulnerability](https://github.com/CasHil/doubletake/security/advisories/new).

The shared function gives the same result as the old pattern on 300,000 random texts made of comment markers. `pnpm run check` passes with 210 tests; the new one keeps a stray `<!--` from hiding a criterion. CodeQL reports no alerts in the changed code.

## Merge Danger

**Door:** two-way

**Blast Radius:** reading descriptions
