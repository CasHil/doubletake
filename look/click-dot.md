## Summary

The red dot that shows a click now fades away after it. Until now it stayed on the spot and could cover the text that the click changed.

## Evidence

The last frame of the same clip, before (left) and after (right). The click changes the number in the button:

![Before, the dot covers the number. After, the button reads "Clicked 1 times"](https://raw.githubusercontent.com/CasHil/doubletake/pr-images/look/click-dot.png)

A new test compares pictures of the button. It fails without the change:

```
before  not ok  the dot is there while clicking, and gone from what the click changed
after   ok      the dot is there while clicking, and gone from what the click changed
```

## Merge Danger

**Door:** two-way

**Blast Radius:** clips
