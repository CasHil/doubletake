# Search the tea list

## Summary

Adds a search field above the list. It matches the name, the kind and the origin of a tea.

## Criteria

1. **Searching shows only the teas that match**
   Given /
   - When type "green" into "Search teas"
   - And press "Enter"
   - Then see "Sencha"
   - And not see "Assam"

2. **A search without results says so**
   Given / (phone, dark)
   - When type "coffee" into "Search teas"
   - And press "Enter"
   - Then see "No teas match"

3. **The full list still shows without a search**
   Given / (kept)
   - Then see "Assam"
   - And see "Rooibos"
