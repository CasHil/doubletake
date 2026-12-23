## Summary

Prepares version 0.1.1, which only has fixes for the clips. The README now says what `kept` does, and links a comment on a real pull request and the security policy.

## Evidence

Before and after, in the README, under the example:

```diff
- It passes only when the steps fail before the change and work after it.
+ It passes only when the steps fail before the change and work after it. For something that
+ should keep working, write `kept`: that plays only after the change.
+
+ See the comment on a real pull request.
```

[The linked comment](https://github.com/CasHil/cashil.dev/pull/130#issuecomment-7952832762) shows the clips before and after.

A test checks that the docs, the example and the changelog all name the version in `package.json`, now 0.1.1. `pnpm run check` passes.

## Merge Danger

**Door:** two-way. The docs name `v0.1.1`, so the release has to follow right after the merge.

**Blast Radius:** docs
