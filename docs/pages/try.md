# Try a change before you push

Play your criteria on your own computer, on the files as they are now. You don't need a commit
or a pull request. This is new in version 0.5.0.

## Run it

Write the criteria in a file outside your repository, such as `/tmp/pr.md`, the way you
[write them in a pull request](criteria.md). Then run this in your repository:

```sh
npx @cashil/doubletake try \
  --body /tmp/pr.md
```

It takes `build`, `start` and the other settings from your [workflow](start.md). For the
first criterion of [splitting the bill](https://github.com/CasHil/doubletake/tree/main/demo/changes/split) it says:

```text
1 of 1 criteria pass.

✓ 1. Splitting the bill shows what each person pays: pass
   Clip: /tmp/doubletake-clips-k5Kpaq/1-side-by-side.webp
```

Open that clip in your browser:

<figure class="takes">
<figcaption><b>Before.</b> You can't split the bill, so this doesn't hold.</figcaption>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="../images/clip-split-still.webp"><img src="../images/clip-split.webp" width="1040" height="2084" loading="lazy" alt="Before: A bill of €80, with no way to split it. The clip ends on: Nothing on the page says &quot;How many people?&quot;. After: Someone types 4 and clicks Split the bill, and the page says €20 each. The clip ends on a tick."></picture>
<figcaption><b>After.</b> It says "€20 each", so it holds.</figcaption>
</figure>

With [versions to pick from](criteria.md#not-sure-how-it-should-look-yet) it makes the one clip that shows them all.

Without `--body` it plays the description of the pull request of the branch you are on. That needs the
[GitHub CLI](https://cli.github.com), logged in. Without it, use `--body`.

## What it compares

- **After** is your folder with everything in it, also what you didn't commit. Files that git ignores,
  such as `.env`, are left out, as they are on GitHub.
- **Before** is the commit where your branch left the main branch. When your workflow has a
  [`base-url`](recorder.md#use-an-app-that-already-runs), it is that address instead, and the first lines say so.
  With `--base main` it builds the commit after all.

Both are built and started in temporary folders, which are gone afterwards. Your app gets port 4173, as on
GitHub, or another one when that is taken. Your own folder, branch and commits stay as they are.

## What you need

- Node 22.18 or newer, and what your app needs to build.
- [ffmpeg](https://ffmpeg.org) with WebP, which makes the clips. On a Mac, the `ffmpeg` of Homebrew has no WebP and
  `ffmpeg-full` does. When it is missing, the message says how to install it.
- The browser of Playwright. When it is missing, the message says how to install it.
- The [GitHub CLI](https://cli.github.com), logged in, when you run it without `--body`.
- On Windows, run it in WSL.
- A branch you trust. It runs the commands of the project on your computer.

It doesn't run the other steps in your workflow. If your app needs a database, start that first. A value that only
GitHub has, such as a secret, is named when you run it, and how to give it. It stops when that is a setting it needs, such as `build`.

## Options

| Option | What it is |
| --- | --- |
| `--body` | A file with the criteria, instead of the description of your pull request. |
| `--build` | The command that installs and builds your app, instead of the one in your workflow. |
| `--start` | The command that starts it on the port in `PORT`, instead of the one in your workflow. |
| `--app` | Where your app already runs with the change in it, instead of starting it. |
| `--old-app` | Where it already runs without the change, instead of starting it. |
| `--base` | The branch or commit to compare with, instead of your main branch. |
| `--out` | The folder for the clips. By default a new temporary folder. |

It ends with exit code 0 when everything passes, 1 when something fails, and 2 when something couldn't be checked or
compared, or it couldn't start. When everything passes but more looks different, it says so and also ends with 0.
