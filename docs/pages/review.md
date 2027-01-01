# The review app

The review app is a pull request page with proof where the code would be: each criterion is
shown like a changed file, with the clip before the change above the one after. It works
on your phone and on a wide screen, which also lists what is ready. It's optional: the same clips are in the comment on the
pull request. You host it yourself on Cloudflare, and [setting it up](#set-it-up) takes about twenty minutes.

<p class="phone"><picture><source media="(prefers-reduced-motion: reduce)" srcset="../images/review-phone-still.webp"><img src="../images/review-phone.webp" width="780" height="1520" alt="The review app on a phone: someone opens a pull request, sees the page before and after with a filter for green chairs, and merges it."></picture></p>

To look around first, clone the repository and run `pnpm install` and
`pnpm run review:demo`.

## Which pull requests you see

A pull request is in the app when you can decide on it, or while it waits for its checks:

- **Ready.** The checks are green, GitHub allows the merge, and the proof is complete. These
  come one by one, and only these give a notification. One that asks you to
  [pick a version](#pick-a-version) is also ready, although its check fails until you pick.
- **Waiting for checks.** Its checks are running or about to start. These are a short list below the
  last one, with links to GitHub.

Everything else isn't in the app, because someone else has to act first. You find it on GitHub:

- a check failed (unless it asks which version to build), there is a conflict, or it is a draft
- a criterion failed or couldn't be checked, or there is no proof
- it still needs a review from someone else
- it builds on another open pull request. It shows up as soon as that one merges
- you sent it back, and there is no new commit
- you left it out in the [settings](#settings), such as one where old and new look the same

When a pull request changes only text (Markdown, reStructuredText or AsciiDoc) and has no
clips, the changed lines are the proof. The app shows them all, before and after, with the
changed words marked. This needs no workflow in the repository. It works for up to 1,000
changed lines.

For code without a screen, such as a library or a command-line tool, you can let named checks
[count as proof](#settings).

A pull request that you approved doesn't come back when it only merges in its base branch,
or when its checks start again: it merges by itself once everything passes on the new
commit. Any other new commit, title or description brings it back, and so does a merge that
GitHub refuses, unless your review went through and another rule blocks the merge: then the
approval stays. You get a notification again when it comes back.
A change of more than 100 files can't be compared, so then every new commit brings it back.

## Pick a version

A pull request can [ask which version to build](criteria.md#not-sure-how-it-should-look-yet). The app then
shows the page as it is now and every version, all playing at once. Tap the one you want, say what you
would change about it, and press Build. Tap "Now" to keep the page as it is.

Your pick goes the same way as [a reason to send something back](#the-reason-you-give). The pull request
comes back once that version is built, with its clips before and after.

A link such as `https://review.example.com/#acme/shop/138` opens the app on that pull request.

## Merge or send back

- **Merge.** Swipe right or use the button. You have 4 seconds to undo it. The app merges
  only the change you saw, and only when every criterion passes and GitHub allows it. When
  a branch rule asks only for your review, as a code owner for example, merging first approves
  the pull request on GitHub. Another rule, such as open conversations, can still refuse the
  merge after that. The app then says why and links to the pull request, where you can merge it
  yourself.
- **Checks outside GitHub Actions**, such as CircleCI, can hold a merge back, but never make a
  pull request ready. In a private repository the token can't read all of them before you review.
  When one isn't green after your review, the app doesn't merge, and says so. When GitHub doesn't
  know yet, the app merges later.
- **Send back.** Swipe left or use the button, and say what needs to change. The comment
  button on a criterion sends the pull request back about that criterion.
- **Move with the keyboard.** <kbd>j</kbd> goes to the next pull request, <kbd>k</kbd> to
  the previous one.
- **Get a notification** when a pull request is ready, if you turn that on.

## Before you merge

Each pull request opens with its summary and what a developer checks before merging:

- how many criteria are proven, on this exact commit
- which [pages you listed](recorder.md) look different
- whether the checks passed, unless they are the proof below the list
- whether the base branch has commits that the clips or pictures don't include
- files that need care, such as a login, payments, the database, dependencies or deploys
- tests that were deleted, or code that changed without one

Dependencies are recognised by their files, for JavaScript and TypeScript, Python, Ruby, PHP,
Go, Rust, Java and Kotlin, .NET, Elixir, Swift and Dart.

What needs a look comes first, then what the app couldn't check. The line of green ticks
below that is what's fine. The list never blocks a merge, and it never says that a pull request is
safe. It goes by file names, so a risky change in an ordinary file doesn't show up. Only for Rust
it also looks inside the file, because tests often live next to the code there.

On a phone, a picture of the result fills the rest of that page, when there is room for it.

The proof comes after that. On a phone, each criterion fills the screen: before and after
play at the same time, above each other, or next to each other for a phone page. A tap on the right
shows the next one, a tap on the left goes back, and the button above a clip shows it on
the whole screen. Each proof moves on by itself after
its clips have played, and stops at the last one. Hold it to stay there while the clip plays on.
Pause, next to the progress bars, freezes the clip as well, also on the whole screen. On a wide
screen, pause is at the top. Each page that looks different comes after
that, with a clip of each changed place, and the changed words one tap away. Without
[a clip](recorder.md#see-what-else-changed), or when your device asks for less motion, you see two pictures of the place. When
the same text changed on several pages, you see it once, and you can tap the other pages.

When a clip already shows what changed on a page, that page isn't a proof of its own. A link under
the clip opens its pictures: "See the whole page", or "Same change on 3 pages" when there are more.
"Back to the clip" plays the clip again. A page stays a proof of its own when it changed in more than
one place, or when other text changed on it.

On a wide screen it's all one page.

## Set it up

This takes about twenty minutes, most of it on two websites. You need a Cloudflare account.
The free plan is enough, but Cloudflare
[asks for payment details](https://developers.cloudflare.com/cloudflare-one/setup) before you
can use its login.

1. **Turn on the login.** In the [Cloudflare dashboard](https://dash.cloudflare.com/), open
   Zero Trust, and choose a team name and the free plan. Then open Integrations, Identity
   providers, Add new identity provider, and choose **One-time PIN**. That mails you a code when
   you log in. A team made since June 2026
   [doesn't have it by itself](https://developers.cloudflare.com/changelog/post/2026-06-18-cloudflare-idp-default/).
2. **Make a Cloudflare token** on the [API tokens page](https://dash.cloudflare.com/profile/api-tokens).
   Choose Create token, Start from scratch, and then Start with an Account policy. Give it these
   permissions, all with Edit: Cloudflare Pages; Access: Apps and Policies; Workers KV Storage. If
   you use your own hostname, add a Zone policy with DNS, Edit.
3. **Make a GitHub token** with
   [this link](https://github.com/settings/personal-access-tokens/new?name=Doubletake&contents=write&pull_requests=write&actions=read),
   which fills in the permissions. For the repositories of an organization, choose it under
   **Resource owner**. It may have to approve the token first. Choose **Only select
   repositories** and pick the ones you want to review. Come back here when you add one: without
   it, the app can show a public repository but can't merge there. The token stops working after
   30 days, unless you choose another date.
4. **Make a private repository** for the app, with these four secrets under Settings, Secrets and
   variables, Actions:
   - `CLOUDFLARE_ACCOUNT_ID`: the account to deploy to. Search for "Copy account ID" in the
     dashboard.
   - `CLOUDFLARE_API_TOKEN`: the token from step 2.
   - `DOUBLETAKE_GITHUB_TOKEN`: the token from step 3.
   - `REVIEWER_EMAILS`: the addresses that may log in, separated by commas.
5. **Add two files** to it from
   [`examples/review-app`](https://github.com/CasHil/doubletake/tree/main/examples/review-app):
   first `doubletake.json` at the top, with your own values, and then `doubletake-review.yml` in
   `.github/workflows`.
6. **Watch it deploy** under Actions, Doubletake review. The second file starts it. It creates the
   project, the login and the storage, and deploys the app. The step "Set up and deploy" ends with
   its address. A new hostname can show "Connection timed out" for the first few minutes, while
   Cloudflare activates it.
7. **Open the app on your phone**, log in, and add it to your home screen. It asks whether you
   want notifications.

The workflow in `examples/review-app` has deployed a test app on GitHub, on the address that
Cloudflare Pages gives. An installation with its own hostname runs with the same steps.

Every half hour, the same workflow merges approved pull requests that had to wait, and sends
the notifications. That is about 1,500 minutes a month in a private repository. To use fewer,
change the `cron` line. GitHub doesn't promise the time: a scheduled run can start hours late
or be skipped, and so can the notification.

GitHub allows a token 5,000 questions an hour. The app and this workflow remember GitHub's
answers, in Cloudflare's cache and in the storage, because
[an unchanged answer doesn't count](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api#use-conditional-requests-if-appropriate).
They still ask GitHub every time, so you never see an old answer.

To see what would happen before you add the files, run this in the folder with your
`doubletake.json`. It needs Node 22.18 or newer:

```sh
git clone --branch v0.5.0 https://github.com/CasHil/doubletake
(cd doubletake && npx --yes pnpm@12 install)
REVIEWER_EMAILS=you@example.com node doubletake/review/deploy.ts --dry-run --settings doubletake.json
```

## Settings

These go in `doubletake.json`. Only `show`, `cloudflareProject` and `accessTeam` are required:

- `show`: which pull requests to show, such as `{ "owner": "acme" }` for all repositories of one
  account, or `{ "repos": ["acme/shop"] }`.
- `cloudflareProject`: the name of the project on Cloudflare Pages.
- `accessTeam`: the name of your Zero Trust team, which is the part before
  `.cloudflareaccess.com`.
- `hostname`: your own address for the app, such as `"review.example.com"`, on a domain in your
  Cloudflare account. By default `null`, for the
  one from Cloudflare Pages. When you change or remove it, the app and its
  login move at the next deploy. The old address stops working, and you turn on notifications again
  at the new one.
- `title`: the name of the app.
- `mergeMethod`: `merge`, `squash` or `rebase`. By default `merge`.
- `deleteMergedBranch`: whether to delete a branch after merging it. By default `true`.
- `proofChecks`: checks that count as proof in a repository, for a pull request without clips.
  For example `{ "acme/cli": ["compare-output"] }`, with the names of the jobs as GitHub shows
  them. One of them has to pass, and nothing else may fail. Only name checks that would fail
  when the behaviour changes by mistake.
- `nothingToCompare`: whether to show a pull request that is ready but has nothing to compare: no
  new clip, no page or end of a `kept` criterion that looks different, and no changed text. By default `show`. Only choose `hide`
  when something else merges those, because then you don't see them in the app. One from a fork
  is still shown.
- `textProof`: which changed text you want to see, per repository. For example
  `{ "acme/shop": ["README.md", "docs/**"] }`. A pull request that only changes
  other text there isn't shown, and with `[]` none are. A repository that isn't listed shows every change. `*` stays in
  one folder, `**` also goes into the folders below it.
- `mergeWithoutProof`: whether you can merge code in a repository that doesn't use Doubletake. By
  default `false`.
- `summaryWordLimit`: warns when the summary of a pull request has more words than this. By
  default `null`, for no limit.
- `sendBack`: where your reason goes. By default a comment. See [below](#the-reason-you-give).

## The reason you give

With `{ "via": "comment" }`, the reason becomes a comment on the pull request. In a public
repository everyone can read it.

With `{ "via": "dispatch", "repo": "acme/shop" }`, it starts a workflow in that repository
with a `doubletake-send-back` event. A pull request in another, private repository gets a
comment instead, so its name and your reason stay out of the logs of that workflow.
One from a fork also gets a comment, which everyone can read in a public repository. Where your
reason becomes a comment (with `comment`, a fork, or another private repository), it is posted
even if there are new commits. When it would start the workflow instead, new commits mean nothing
is sent or posted, and the app tells you so.
[`examples/send-back.yml`](https://github.com/CasHil/doubletake/blob/main/examples/send-back.yml)
is a workflow that lets Claude fix the pull request. Claude can change and add files there, but
not delete or rename them. After you [pick a version](#pick-a-version), it also puts the criteria of that
version in the description, which needs a token with Pull requests set to read and write. The workflow has fixed a test pull request on GitHub, with
`claude_code_oauth_token` from a Claude subscription in place of the API key.

## Who can open it

Only the addresses in `REVIEWER_EMAILS`. The app checks the login on every request, except
for its icons. The GitHub token stays on the server, and never reaches your phone.

The app believes the results that are stored with the clips. Anyone who can push to your repository can
change those, so it protects you from mistakes and not from a colleague who means harm.
