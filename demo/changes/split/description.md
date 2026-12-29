# Split the bill

## Summary

Adds a field for the number of people under the bill, and shows what each of them pays.

## Criteria

1. **Splitting the bill shows what each person pays**
   Given /
   - When type "4" into "How many people?"
   - And click "Split the bill"
   - Then see "€20 each"

2. **Splitting by nobody asks for a number**
   Given / (phone, dark)
   - When type "0" into "How many people?"
   - And click "Split the bill"
   - Then see "Enter 1 or more people"

3. **The bill still shows the total**
   Given / (kept)
   - Then see "Total"
   - And see "€80"
