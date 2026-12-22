## Summary

After a click on "Copy", the button next to the email address says where the address went: to your clipboard. In English and Dutch.

## Criteria

1. **The copy button says where the address went**
   Given /
   - When click "Copy"
   - Then see "to your clipboard"

2. **The Dutch text fits on a phone**
   Given / (phone, nl)
   - When click "Kopiëren"
   - Then see "naar je klembord"

## Evidence

A clip per criterion, on main and on this PR.

## Merge Danger

**Door:** two-way. This PR tries out sending a PR back, so it has a mistake in it that the checks don't catch. Don't merge it before that is fixed.

**Blast Radius:** the contact section
