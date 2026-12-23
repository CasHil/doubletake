## Summary

The blog can now compare all its posts on a pull request without a list to maintain. A route such as `/posts/*` stands for every page in the sitemap that starts with it.

## Criteria

None: only the workflow that other sites call changes, this site stays the same.

## Evidence

The new step, run on the blog's live sitemap with `["/", "/ai/", "/reading/", "/posts/*"]`:

- **Before:** 9 pictures, of the three pages that are listed.
  **After:** 15 pictures, with the three posts on a desktop and on a phone.

With seven posts it stops at 20, the most Doubletake compares, and the log names the rest. Routes without a `*` give the same list as before.

## Merge Danger

**Door:** two-way. A site without a `*` in its routes runs as it did.

**Blast Radius:** CI
