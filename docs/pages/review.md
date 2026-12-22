# The review app

The review app is a pull request page with proof where the code would be: each criterion is
shown like a changed file, with the clip before the change next to the one after. It works
on your phone and on a wide screen, which also lists every open pull request. You host it yourself on Cloudflare. It's optional: the same clips are
in the comment on the pull request.

> A new hostname can show "Connection timed out" for the first few minutes after the first
> deploy, while Cloudflare activates it.

To look around first, clone the repository and run `pnpm install` and
`pnpm run review:demo`.

## What you can do

- **Merge.** Swipe right or use the button. You have 4 seconds to undo it. The app merges
  only the commit you saw, and only when every criterion passes and GitHub allows it.
- **Send back.** Swipe left or use the button, and say what needs to change. The comment
  button on a criterion sends the pull request back about that criterion.
- **Move with the keyboard.** <kbd>j</kbd> goes to the next pull request, <kbd>k</kbd> to
  the previous one.
- **Approve a stack.** When a pull request builds on another one, the button says Approve.
  It merges after the one below it.
- **Get a notification** when a pull request is ready, if you turn that on.

## Before you merge

Above the clips, each pull request lists what a developer checks before merging:

- how many criteria are proven, on this exact commit
- which [pages you listed](recorder.md) look different, with pictures below the clips
- whether the checks passed
- whether the base branch has commits that the clips don't include
- files that need care, such as a login, payments, the database, dependencies or deploys
- tests that were deleted, or code that changed without one

What needs a look is always visible. The rest is one tap away, and says "not checked" when
the app doesn't know. The list never blocks a merge, and it never says that a pull request is
safe. It goes by file names, so a risky change in an ordinary file doesn't show up.

## Set it up

You need a Cloudflare account with Zero Trust turned on, because Cloudflare Access handles
the login.

1. Fork the Doubletake repository.
2. Copy `review/settings.example.json` to `review/settings.json`, fill it in and commit it.
3. Copy `review/workflow.example.yml` to `.github/workflows/doubletake-review.yml`.
4. Add these secrets to the fork, under Settings, then Secrets and variables, then Actions:
   - `CLOUDFLARE_ACCOUNT_ID`: the account to deploy to.
   - `CLOUDFLARE_API_TOKEN`: a token that can edit Cloudflare Pages, Access apps and
     policies, and Workers KV storage. With your own hostname, also the DNS of that zone.
   - `DOUBLETAKE_GITHUB_TOKEN`: a fine-grained token for the repositories you show. It reads
     and writes contents and pull requests, and reads actions.
   - `REVIEWER_EMAILS`: the addresses that may log in, separated by commas.
5. Run the workflow. It creates the project, the login and the storage, and deploys the app.

To see what would happen without changing anything, run
`node review/deploy.ts --dry-run` with the same values in your environment.

## Settings

Everything else is in `review/settings.json`:

- `show`: which pull requests to show, such as `{ "owner": "acme" }` for all repositories of one
  account, or `{ "repos": ["acme/shop"] }`.
- `cloudflareProject`: the name of the project on Cloudflare Pages.
- `accessTeam`: the name of your Zero Trust team, which is the part before
  `.cloudflareaccess.com`.
- `hostname`: your own address for the app, or `null` to use the one from Cloudflare Pages.
- `title`: the name of the app.
- `clipsBranch`: the branch with the clips. By default `doubletake-clips`.
- `mergeMethod`: `merge`, `squash` or `rebase`.
- `deleteMergedBranch`: whether to delete a branch after merging it. By default `true`.
- `mergeWithoutProof`: whether you can merge in a repository that doesn't use Doubletake. By
  default `false`.
- `summaryWordLimit`: warns when the summary of a pull request has more words than this. By
  default `null`, for no limit.
- `sendBack`: where your reason goes. See below.

## Where a reason goes

With `{ "via": "comment" }`, the reason becomes a comment on the pull request. In a public
repository everyone can read it.

With `{ "via": "dispatch", "repo": "acme/shop" }`, it starts a workflow in that repository
with a `doubletake-send-back` event.
[`examples/send-back.yml`](https://github.com/CasHil/doubletake/blob/main/examples/send-back.yml)
is a workflow that lets Claude fix the pull request. It is checked with a linter and its
scripts were run on their own, but it hasn't run on GitHub yet.

## Who can open it

Only the addresses in `REVIEWER_EMAILS`. The app checks the login on every request, except
for its icons. The GitHub token stays on the server, and never reaches your phone.

The app believes the results on the clips branch. Anyone who can push to your repository can
change those, so it protects you from mistakes and not from a colleague who means harm.
