## Summary

Prepares version 0.2.0 and makes the package ready for npm as `@cashil/doubletake`. The docs, the examples and the changelog name the new version.

## Evidence

The package was published to a local npm registry and run from an empty folder, against the old and new version of the tea shop from `demo/`:

**Before**

```
$ npx -y @cashil/doubletake keep 1 --url http://localhost:4502
npm error 404  '@cashil/doubletake@*' is not in this registry.
```

**After**

```
$ npx -y @cashil/doubletake keep 1 --url http://localhost:4502 --base-url http://localhost:4501 --body description.md
Wrote tests/searching-shows-only-the-teas-that-match.spec.ts

- Passes on http://localhost:4502, 3 times in a row.
- Fails on the old version. It waited for getByLabel('Search teas').
```

The package holds four files: the license, the README, `package.json` and the command (130 kB packed).

## Merge Danger

**Door:** two-way. Nothing is published by merging.

**Blast Radius:** small. The docs name `v0.2.0` and the npm package, which exist once the release is out.
