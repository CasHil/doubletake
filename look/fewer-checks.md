## Summary

CI stops checking commit authorship and prose style. That removes two scripts, the Vale settings and a checkout of another repository. The check job's token can now only read.

## Evidence

Steps of the `check` job, before and after:

```diff
- Commits and description credit no tool
  The description has its sections
  No new JavaScript files
  Everything installed has a fixed version
- Check out CasHil/cashil.dev (styles)
- The README, the docs and the skill pass Vale
  pnpm install, browser and ffmpeg
  pnpm run check
```

`pnpm run check` passes, with the same 209 tests.

## Merge Danger

**Door:** two-way. Types, lint, unused code and tests are unchanged, and so is the agent that tries out a pull request.

**Blast Radius:** CI
