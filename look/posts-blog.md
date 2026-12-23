## Summary

Every pull request now also compares the posts with their figures, on a desktop and on a phone. They come from the sitemap, so a new post is compared too.

## Criteria

None: only the list of compared pages changes, the site stays the same.

## Evidence

This pull request runs the longer list on itself. Its comment is below.

- **Before:** 9 pictures: the home, AI and reading list pages.
  **After:** 15 pictures: those and the three posts.

## Merge Danger

**Door:** two-way. Merge after [cashil.dev's part](https://github.com/CasHil/cashil.dev/pulls?q=is%3Apr+head%3Afeat%2Fcompare-posts), which reads the `*`.

**Blast Radius:** CI
