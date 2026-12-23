## Summary

CI now runs `pnpm run check` and the agent that tries out the change, and nothing else. The scripts for authorship, prose, descriptions, JavaScript files and version pins are gone. The check job's token can only read.

## Evidence

Steps of the `check` job:

```diff
- Commits and description credit no tool
- The description has its sections
- No new JavaScript files
- Everything installed has a fixed version
- Check out CasHil/cashil.dev (styles)
- The README, the docs and the skill pass Vale
  pnpm install, browser and ffmpeg
  pnpm run check
```

`pnpm run check` still passes with 209 tests. Actions stay pinned to a commit and tools to a version.

## Merge Danger

**Door:** two-way. Types, lint, unused code and tests are unchanged.

**Blast Radius:** CI
