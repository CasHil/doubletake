## Summary

Prepares version 0.1.0: the version number, a changelog with the known limits, and examples that name the exact version instead of `main`.

## Evidence

All tests pass. The changelog names what hasn't been tried yet.

## Merge Danger

**Door:** one-way once the tag `v0.1.0` exists, because others can depend on it. The examples only work from the moment that tag is there, so merge and tag together. Stacked on the setup guide.

**Blast Radius:** docs and examples
