## Summary

With `sendBack` set to a workflow in another repository, your reason and the name of a private repository could end up in that workflow's logs. A private pull request now gets a comment instead, and the app says so.

## Evidence

A test sends a private pull request back with the workflow in another repository (comment) and in its own (workflow). It fails on the old code.

## Merge Danger

**Door:** two-way. It builds on the pull request for named checks.

**Blast Radius:** sending back
