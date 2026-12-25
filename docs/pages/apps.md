# Settings for your kind of app

The workflow in [get started](start.md) is for a Node app with one `package.json`. For another
kind, change only the lines shown here. Each one was tried on a small new app.

Keep `setup-node` in the workflow, also when your app doesn't use Node: Doubletake itself runs
on it.

## A static site

There is nothing to build, so leave `build` out:

```yaml
- uses: CasHil/doubletake/action@v0.3.0
  with:
    start: python3 -m http.server "$PORT"
```

## A site under a path

A site on GitHub Pages often lives under a path, such as `/blog/`, and answers 404 on `/`. Say
where to look for it:

```yaml
- uses: CasHil/doubletake/action@v0.3.0
  with:
    build: npm ci && npm run build
    start: npm run preview -- --port "$PORT"
    ready-path: /blog/
```

Write the whole path in your criteria too, such as `Given /blog/about/`.

## Monorepos and pnpm

The step that installs pnpm reads the version from your `package.json`, so it needs a checkout
first:

```yaml
- uses: actions/checkout@v7
  with:
    persist-credentials: false
- uses: pnpm/action-setup@v6
- uses: actions/setup-node@v7
  with:
    node-version: 22
- uses: CasHil/doubletake/action@v0.3.0
  with:
    working-directory: apps/web
    build: pnpm install --frozen-lockfile && pnpm build
    start: pnpm start
```

This is for Next.js, which reads `PORT` itself. pnpm finds the lockfile at the top of the
repository.

- The version is the `packageManager` line in that `package.json`. Is it in a subfolder? Then add
  `package_json_file: web/package.json` to the pnpm step.
- For Vite, write `pnpm preview --port "$PORT"`. With the extra `--` that npm needs, the port is
  ignored.

## Python

```yaml
- uses: actions/setup-python@v7
  with:
    python-version: '3.13'
- uses: CasHil/doubletake/action@v0.3.0
  with:
    build: pip install -r requirements.txt && python manage.py migrate && python manage.py loaddata demo
    start: python manage.py runserver "$PORT"
```

This is for Django, with [test data](#test-data) in a fixture called `demo`.

## Ruby

This is for Rails. Like pnpm, the step that installs Ruby reads the version from your repository:

```yaml
- uses: actions/checkout@v7
  with:
    persist-credentials: false
- uses: ruby/setup-ruby@v1
- uses: CasHil/doubletake/action@v0.3.0
  with:
    build: bundle install && bin/rails db:prepare
    start: bin/rails server -p "$PORT"
```

## Laravel

```yaml
- uses: shivammathur/setup-php@v2
  with:
    php-version: '8.4'
- uses: actions/setup-node@v7
  with:
    node-version: 22
- uses: CasHil/doubletake/action@v0.3.0
  with:
    build: composer install && cp .env.example .env && php artisan key:generate && touch database/database.sqlite && php artisan migrate --seed --force && npm ci && npm run build
    start: LOG_CHANNEL=stderr php artisan serve --port="$PORT"
```

This is with SQLite. `LOG_CHANNEL` puts its errors in the log of the job.

## A website with its own API

Start both in one command, and give the API its own port. Otherwise it also listens on the
`PORT` that is meant for the website:

```yaml
- uses: CasHil/doubletake/action@v0.3.0
  with:
    build: npm ci --prefix server && npm ci --prefix client && npm run build --prefix client
    start: PORT=3001 npm start --prefix server & npm run preview --prefix client -- --port "$PORT"
    ready-path: /api/todos
```

`ready-path` is an address of the API, asked through the website. Without it, the website can be
filmed while the API is down, and a criterion such as "the home page opens" then still passes.

## Environment variables

A `.env` file isn't in your repository, so set what your app needs on the job:

```yaml
jobs:
  doubletake:
    env:
      SESSION_SECRET: only-for-filming
```

Don't use production secrets, because [the code of the pull request can read them](security.md).

## Test data

The machine starts without a database. Let `build` make one and fill it, with a seed script or
a fixture, and add the account that your [login script](recorder.md#logins-and-stored-settings)
uses.

- **Each branch builds its own.** A database file inside your repository is new for each branch.
  A database outside it is shared, and the branch of the pull request goes first.
- **Criteria share it.** They play one after the other on the same app. When the first one
  deletes a booking, it's gone for the second one, and after logging out the next one may
  not be logged in. Give each criterion its own data, or make it one criterion.
