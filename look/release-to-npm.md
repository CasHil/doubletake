## Summary

A new GitHub release now uploads its package to npm. It waits there until a maintainer approves it on npmjs.com. No npm token is stored: npm will trust this workflow by its name.

## Evidence

**Before:** a release came with these steps on a laptop.

```
npm login      confirm in the browser within 5 minutes
npm publish    confirm in the browser within 5 minutes
```

**After:** the same workflow in a private test repository, started by a push instead of a release, with `--dry-run` and version 0.2.1:

```
pack    success
stage   success
  npm notice Staging to https://registry.npmjs.org/ with tag latest and public access (dry-run)
  + @cashil/doubletake@0.2.1 (staged)
```

Its package for 0.2.0 has the same checksum as the one on npm (`62e1e9611b6f…`), and npm refused to upload that version twice.

Not tried yet: the real upload. npm only trusts a new workflow for two days until its first release, so linking it belongs to the next version.

## Merge Danger

**Door:** two-way. Nothing runs before the next release.

**Blast Radius:** releases only. Without the link on npm, the upload fails and nothing is published.
