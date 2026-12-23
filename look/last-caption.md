## Summary

A clip now always ends on its red or green caption. When a busy machine recorded less film than the take lasted, that last caption fell off the end. The clip now holds its last frame until the caption has been shown.

## Evidence

Last frame of a clip whose film stops half a second before the verdict, before and after:

![Before: the bar still shows the step. After: the bar is green with the verdict.](https://raw.githubusercontent.com/CasHil/doubletake/pr-images/look/last-caption.png)

The new test fails without the change (`the caption is rgb(15, 21, 38)`) and passes with it. On a machine kept busy on purpose, the recording tests failed 1 run in 4 before, and passed 8 of 8 after.

## Merge Danger

**Door:** two-way

**Blast Radius:** clips
