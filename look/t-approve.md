## Summary

The "Page not found" page now says why: the address doesn't exist, or the page has moved. In English and Dutch.

## Criteria

1. **A wrong address gets an explanation**
   Given /nothing-here
   - Then see "or the page has moved"

2. **The Dutch explanation reads well on a phone**
   Given /nothing-here (phone, nl)
   - Then see "of de pagina is verhuisd"

## Evidence

A clip per criterion, on main and on this PR.

## Merge Danger

**Door:** two-way.

**Blast Radius:** the "Page not found" page
