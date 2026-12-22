## Summary

The description check reads criteria the way Doubletake does: any language as a page option, a page starts with one `/`, and more than three criteria need `<!-- doubletake: allow-more -->`.

## Evidence

I compared the check with Doubletake's parser on 39 descriptions. They disagreed on five before this change and on none after it. `pr-body.test.ts` covers three of those.

## Merge Danger

**Door:** two-way. It belongs with [cashil.dev#138](https://github.com/CasHil/cashil.dev/pull/138), which has the same copy of the script. The copies in blog, informatica and olaf-rs still ask for the old `allow-more` line.

**Blast Radius:** PR descriptions
