## Summary

A clip of a desktop page now closes in on the part that the steps touch, so you can read it on a phone. The old version ends at the same place. When a close-up could hide something, you get the whole window.

## Evidence

The last moment of the same two clips on a phone, for `Then see "slides 9 tot 11"`:

| Before | After |
| --- | --- |
| <img src="https://github.com/CasHil/doubletake/blob/b7f17ac7ff7d78e434b557b6c4fe88522d6cc23e/look/legible-clip-before.png?raw=true" width="380" alt="Two clips of a whole window with tiny text. The old version shows another part of the page."> | <img src="https://github.com/CasHil/doubletake/blob/b7f17ac7ff7d78e434b557b6c4fe88522d6cc23e/look/legible-clip-after.png?raw=true" width="380" alt="Two clips of the same place. The old one says slide 9 tot 11, the new one slides 9 tot 11."> |

You get the whole window when the change itself fails, when that place was empty before, after a `not see`, and when the last step isn't a `see`. New tests cover these, and steps near an edge, steps far apart, a part of the page that scrolls, and phone pages, which stay whole.

Clips and pictures can also be taller in the app: up to 44% of the screen height, from 26%.

## Merge Danger

**Door:** two-way.

**Blast Radius:** every clip of a desktop page.
