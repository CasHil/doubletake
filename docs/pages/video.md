# Make a demo video

Write down what you want to show, and one command makes a video of it, for a presentation or a
post. When the app changes, run it again.

<video src="../images/demo.mp4" poster="../images/demo-still.webp" width="1920" height="1080" controls muted playsinline preload="metadata" aria-label="A bill of €80 is split between four people: €20 each."></video>

## What you need

- Doubletake 0.5.0 or newer, and Node 22.18 or newer.
- [ffmpeg](https://ffmpeg.org). The normal install is fine.
- The browser of Playwright. When it is missing, the message says how to install it.

## Make one

Write the steps in a file, such as `demo.md`, in [the same words as criteria](criteria.md#steps). These made the
video above:

```md
## Criteria

1. **Split the bill in one go**
   Given /
   - When type "4" into "How many people?"
   - And click "Split the bill"
   - Then see "€20 each"
```

Start your app, and run this:

```sh
npx @cashil/doubletake video \
  --body demo.md \
  --app http://localhost:3000 \
  --width 800
```

It writes `demo.mp4`: 1920 by 1080, without sound. Long waits are cut, and the pointer shows each click.

- Want more parts? Add a 2. Without `Given` it goes on where part 1 stopped. From one `Given` to the next takes at most two minutes.
- End a part with `see`, so it waits until the result is there. When something keeps moving, use `wait` to show it.

When a step can't be done, it says which one and makes no video.

## Options

| Option | What it is |
| --- | --- |
| `--body` | The file with the steps. |
| `--app` | The address where your app is running. |
| `--setup` | [The setup script](recorder.md#logins-and-stored-settings), for an app with a login. The video shows whatever that account sees. |
| `--width` | How wide the window on a computer is, in pixels. By default 1400. A narrower one, such as 800, shows a small app larger. |
| `--titles` | Shows the title of each part above it. |
| `--out` | The name of the video. By default `demo.mp4`. |
