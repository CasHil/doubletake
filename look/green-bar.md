## Summary

A clip that passes ends on a green bar again. On a pale page the bar could turn grey, because the colours of the GIF were chosen only from the parts that move.

## Evidence

The last frame of two clips of the demo app, before (top) and after (bottom). The failing clip stays red, and the passing one goes from grey to green:

![The bar of the passing clip is grey before and green after](https://raw.githubusercontent.com/CasHil/doubletake/pr-images/look/green-bar.png)

A new test makes a clip of a pale page and reads the colour of the bar:

```
before  not ok  the caption is rgb(15, 21, 38)
after   ok      the last caption keeps its colour on a pale page
```

All 207 tests pass. The five clips of the demo app are 1.6 MB together, and were 2.0 MB.

## Merge Danger

**Door:** two-way

**Blast Radius:** clips
