## Summary

**For you** in the review app now only has pull requests where you can compare old and new. The others go to **Not yet** with the reason and give no notification. You can still merge them there. A new setting, `textProof`, says which changed text to ask about.

## Evidence

A pull request in the demo that moves code, with three pages that look the same:

| Before | After |
| --- | --- |
| <img src="https://github.com/CasHil/doubletake/blob/7179596fdabb7095a58ead3431291604381c0810/look/foryou-before.png?raw=true" width="380" alt="For you has 4 pull requests. This one is among them and says Ready to merge."> | <img src="https://github.com/CasHil/doubletake/blob/7179596fdabb7095a58ead3431291604381c0810/look/foryou-after.png?raw=true" width="380" alt="For you has 3 pull requests. This one is in Not yet and says Nothing to compare, old and new look the same."> |

With `"textProof": { "acme/site": [...] }`, for a pull request that only changes `docs/returns.md` (checked in `review/server/words.test.ts`):

| Setting | Before | After |
| --- | --- | --- |
| not listed | For you | For you |
| `["docs/**"]` | no such setting | For you |
| `["*.md"]` or `[]` | no such setting | Not yet: "It only changes text that your settings leave out" |

New tests also cover pages that look the same, clips that only show what already worked, and checks as proof. To try it, run `pnpm run review:demo` and look for #136.

## Merge Danger

**Door:** two-way.

**Blast Radius:** which pull requests the review app shows first and notifies about.
