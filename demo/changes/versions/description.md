# Split the bill

## Summary

Shows what each person pays, in three versions to pick from.

## Versions

1. Type it
   Given /?variant=a (phone)
   - When type "4" into "How many people?"
   - And click "Split the bill"
   - Then see "€20 each"

2. Count up
   Given /?variant=b (phone)
   - When click "More people"
   - And click "More people"
   - And click "More people"
   - Then see "€20 each"

3. Tap a number
   Given /?variant=c (phone)
   - When click "4"
   - Then see "€20"
