## Summary

Doubletake now asks again, up to twice, when the browser refuses to take a picture. One refused caption picture threw away the whole clip and left the criterion unchecked.

## Evidence

A run where it happened, [on a pull request that doesn't touch clips](https://github.com/CasHil/doubletake/actions/runs/51519813435/job/159220713712):

```text
after 1: Couldn't play it: page.screenshot: Protocol error (Page.captureScreenshot): Unable to capture screenshot
```

Two captions drawn while the third picture is refused once, on purpose:

```text
before   Error: page.screenshot: Protocol error (Page.captureScreenshot): Unable to capture screenshot
after    13 caption pictures
```

After three refusals in a row, or any other error, it still stops with that error.

## Merge Danger

**Door:** two-way.

**Blast Radius:** the pictures behind captions and page comparisons.
