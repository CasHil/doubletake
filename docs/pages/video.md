# Make a demo video

Write down what you want to show, and one command makes a video of it, for a presentation or a
post. When the app changes, run it again. This is new in version 0.5.0.

<video src="../images/demo.mp4" poster="../images/demo-still.webp" width="1920" height="1080" controls muted playsinline preload="metadata" aria-label="A video in two parts. A bill of €80 is split between four people on a computer, and between two on a phone."></video>

## Make one

Write the steps in a file, such as `demo.md`, in [the same words as criteria](criteria.md#steps). Each number is a part
of the video, and with `--titles` its title is shown above it. These made the video above:

```md
## Criteria

1. **Split the bill in one go**
   Given /
   - When type "4" into "How many people?"
   - And click "Split the bill"
   - Then see "€20 each"

2. **On your phone too**
   Given / (phone)
   - When type "2" into "How many people?"
   - And click "Split the bill"
   - Then see "€40 each"
```

Start your app, and run this:

```sh
npx @cashil/doubletake video --body demo.md --app http://localhost:3000
```

It writes `demo.mp4`: 1920 by 1080, without sound. Long waits are cut, and the pointer shows each click.

- Show one whole feature in one go: leave out `Given` in the next part, and it goes on where the last one stopped.
- It only shows the app as it is now. There is no before, and no verdict.
- When a step can't be done, it says which one and makes no video.
- End a part with `see`, so it waits until the result is there. When something keeps moving, use `wait` to show it.
- A part can't be longer than two minutes.

## Options

| Option | What it is |
| --- | --- |
| `--body` | The file with the steps. |
| `--app` | The address where your app is running. |
| `--setup` | [The setup script](recorder.md#logins-and-stored-settings), for an app with a login. The video shows whatever that account sees. |
| `--titles` | Shows the title of each part above it. |
| `--out` | The name of the video. By default `demo.mp4`. |

## What you need

- Node 22.18 or newer.
- [ffmpeg](https://ffmpeg.org) with H.264, which the usual ones have.
- The browser of Playwright. When it is missing, run `npx playwright install chromium`.
