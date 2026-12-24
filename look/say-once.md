## Summary

A pull request in the review app shows its whole summary. The branch names, the word Ready and the line above the buttons are gone. It only warns about newer commits when clips or pictures miss them.

## Evidence

Before on the left, after on the right:

<img src="https://github.com/CasHil/doubletake/blob/da6bbaadb1d60d300eea72e7c04f3c8408e0ad7c/look/say-once.png?raw=true" width="800" alt="Before, the summary ends in three dots under a row of branch names. After, it is complete and that row is gone.">

The warnings on a pull request without clips or pictures, one commit behind:

```text
before   main has moved on: The clips don't include 1 newer commit
after    (none)
```

A pull request into another branch than the main one says so, such as "Into release".

## Merge Danger

**Door:** two-way.

**Blast Radius:** the review app.
