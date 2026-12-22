## Summary

The "Copy" button next to the email address keeps its width after a click. It used to grow when "Copy" turned into "Copied". In English and Dutch.

## Criteria

1. **The copy button still confirms the copy**
   Given / (kept)
   - When click "Copy"
   - Then see "Copied"

2. **The Dutch button still fits on a phone**
   Given / (phone, nl, kept)
   - When click "Kopiëren"
   - Then see "Gekopieerd"

## Evidence

Measured on both builds, in English and Dutch, on screens of 1280, 390 and 320 pixels wide. On main the button grows by 12 pixels in English and 17 in Dutch. Here it stays the same width, and nothing scrolls sideways.

## Merge Danger

**Door:** two-way. The button takes up to 56 pixels more room, which stays empty until the click.

**Blast Radius:** the contact section
