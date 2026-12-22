## Summary

Doubletake waited 17 minutes for GitHub's Ubuntu mirror without filming anything. After three minutes it now leaves that mirror out and tries again with Ubuntu's own.

## Evidence

- **Before:** [this olaf-rs run](https://github.com/CasHil/olaf-rs/actions/runs/51092762197) was still downloading 22 MB of fonts after 17 minutes, when a new push stopped it.
- **After:** with a fake mirror that never answers and a limit of three seconds, the script switches and finishes. When both fail, it fails.

This repository's own check installs its browser with the same script.

## Merge Danger

**Door:** two-way.

**Blast Radius:** the install step
