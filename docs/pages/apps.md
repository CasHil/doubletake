# Settings for your kind of app

The workflow in [get started](start.md) is for a Node app with one `package.json`. For another
kind, find it here. Each one was tried on a small new app.

- The Doubletake step shown here replaces the one in that workflow.
- When there are steps above it, put them before it too.
- Keep `setup-node` in the workflow, also when your app doesn't use Node: Doubletake itself runs on it.

## Static sites

### A static site

There is nothing to build, so leave `build` out:

```yaml
- uses: CasHil/doubletake/action@v0.5.0
  with:
    start: python3 -m http.server "$PORT"
```

### A site under a path

A site on GitHub Pages often lives under a path, such as `/blog/`, and answers 404 on `/`. Say
where to look for it:

```yaml
- uses: CasHil/doubletake/action@v0.5.0
  with:
    build: npm ci && npm run build
    start: npm run preview -- --port "$PORT"
    ready-path: /blog/
```

Write the whole path in your criteria too, such as `Given /blog/about/`.

## Languages and frameworks

### Python

```yaml
- uses: actions/setup-python@v7
  with:
    python-version: '3.13'
- uses: CasHil/doubletake/action@v0.5.0
  with:
    build: >-
      pip install -r requirements.txt
      && python manage.py migrate
      && python manage.py loaddata demo
    start: python manage.py runserver "$PORT"
```

This is for Django, with [test data](#test-data) in a fixture called `demo`.

### Ruby

This is for Rails. Like pnpm, the step that installs Ruby reads the version from your repository:

```yaml
- uses: actions/checkout@v7
  with:
    persist-credentials: false
- uses: ruby/setup-ruby@v1
- uses: CasHil/doubletake/action@v0.5.0
  with:
    build: bundle install && bin/rails db:prepare
    start: bin/rails server -p "$PORT"
```

For a Jekyll site without a `.ruby-version` file, name the version and the path of the site:

```yaml
- uses: ruby/setup-ruby@v1
  with:
    ruby-version: '3.4'
- uses: CasHil/doubletake/action@v0.5.0
  with:
    build: bundle install
    start: bundle exec jekyll serve --port "$PORT" --baseurl /docs
    ready-path: /docs/
```

### Laravel

```yaml
- uses: shivammathur/setup-php@v2
  with:
    php-version: '8.4'
- uses: actions/setup-node@v7
  with:
    node-version: 22
- uses: CasHil/doubletake/action@v0.5.0
  with:
    build: >-
      composer install
      && cp .env.example .env
      && php artisan key:generate
      && touch database/database.sqlite
      && php artisan migrate --seed --force
      && npm ci && npm run build
    start: LOG_CHANNEL=stderr php artisan serve --port="$PORT"
```

This is with SQLite. `LOG_CHANNEL` puts its errors in the log of the job.

### Plain PHP

The machine already has PHP, and its own server is enough for an app without a build step:

```yaml
- uses: CasHil/doubletake/action@v0.5.0
  with:
    build: php scripts/seed.php
    start: php -S localhost:"$PORT"
```

### Go

This is for an app that takes its port as a flag:

```yaml
- uses: actions/checkout@v7
  with:
    persist-credentials: false
- uses: actions/setup-go@v6
  with:
    go-version-file: go.mod
- uses: CasHil/doubletake/action@v0.5.0
  with:
    build: go build -o app .
    start: ./app --port "$PORT"
```

### Rust

This is for an app that reads `PORT` itself, with a program called `shop`:

```yaml
- uses: CasHil/doubletake/action@v0.5.0
  with:
    build: cargo build --locked
    start: ./target/debug/shop
```

Each branch compiles everything. Don't share a target folder between them to save time: the base
branch then starts with the program of the pull request.

### Java

This is for Spring Boot with Maven:

```yaml
- uses: actions/setup-java@v6
  with:
    java-version: '21'
    distribution: temurin
- uses: CasHil/doubletake/action@v0.5.0
  with:
    build: ./mvnw -B -DskipTests package
    start: java -jar target/*.jar --server.port="$PORT"
```

### ASP.NET

```yaml
- uses: actions/setup-dotnet@v6
  with:
    dotnet-version: 10.0.x
- uses: CasHil/doubletake/action@v0.5.0
  with:
    build: dotnet publish src/Web -o out
    start: cd out && dotnet Web.dll --urls "http://localhost:$PORT"
```

## More than one part

### A website with its own API

Start both in one command, and give the API its own port. Otherwise it also listens on the
`PORT` that is meant for the website:

```yaml
- uses: CasHil/doubletake/action@v0.5.0
  with:
    build: >-
      npm ci --prefix server
      && npm ci --prefix client
      && npm run build --prefix client
    start: >-
      PORT=3001 npm start --prefix server
      & npm run preview --prefix client -- --port "$PORT"
    ready-path: /api/todos
```

`ready-path` is an address of the API, asked through the website. Without it, the website can be
filmed while the API is down, and a criterion such as "the home page opens" then still passes.

### An app that gets its data from another server

Data from the network differs per run, and when that server is down, a good change looks broken. Write a small server that gives fixed answers, start it next to
the app, and point the app to it:

```yaml
- uses: CasHil/doubletake/action@v0.5.0
  with:
    build: npm ci && VITE_API_URL=http://localhost:3001 npm run build
    start: node .github/pretend-api.ts & npm run preview -- --port "$PORT"
```

For your first criterion, quote a text that comes from that data. A menu also shows when every request
fails.

### Monorepos and pnpm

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
- uses: CasHil/doubletake/action@v0.5.0
  with:
    working-directory: apps/web
    build: pnpm install --frozen-lockfile && pnpm build
    start: pnpm start
```

This is for Next.js, which reads `PORT` itself. pnpm finds the lockfile at the top of the
repository.

- The version is the `packageManager` line in that `package.json`. Is it in a subfolder? Then add
  `package_json_file: web/package.json` to the pnpm step. Without such a line, write the version
  in the workflow, as `version: 12` under the `with` of the pnpm step.
- For Vite, write `pnpm preview --port "$PORT"`. With the extra `--` that npm needs, the port is
  ignored.
- Doubletake shows one app per repository. If you run it for a second one, the last run to finish
  replaces the comment and the clips of the other, also in the review app. The check of each run
  still passes or fails on its own.

### Git submodules

Doubletake checks out each branch without its submodules. Fetch them at the start of `build`:

```yaml
- uses: CasHil/doubletake/action@v0.5.0
  with:
    build: git submodule update --init && npm ci && npm run build
    start: npm run preview -- --port "$PORT"
```

This works for public submodules.

## Settings and data

### Environment variables

A `.env` file isn't in your repository, so set what your app needs on the job:

```yaml
jobs:
  doubletake:
    env:
      SESSION_SECRET: only-for-filming
```

An app that wants to know its own address, as `APP_URL`, `SITE_ROOT` or a list of allowed hosts,
gets `http://localhost:4173`. With `127.0.0.1` there, logging in can fail.

Don't use production secrets, because [the code of the pull request can read them](security.md).

### Test data

The machine starts without data. Let `build` make one and fill it, with a seed script or
a fixture, and add the account that your [login script](recorder.md#logins-and-stored-settings)
uses.

- **Each branch builds its own.** A database file inside your repository is new for each branch.
  A database outside it is shared, and the branch of the pull request goes first. What its criteria
  add there can then show up as a changed page.
- **Criteria share it.** They play one after the other on the same app. When the first one
  deletes a booking, it's gone for the second one, and after logging out the next one may
  not be logged in. Give each criterion its own data, or make it one criterion.

### PostgreSQL, MySQL and Redis

A database server runs next to the app, so both branches share it. Let `build` throw the database
away and make it again, or the base branch finds the data and the tables of the pull request:

```yaml
jobs:
  doubletake:
    services:
      postgres:
        image: postgres:17
        env:
          POSTGRES_PASSWORD: postgres
        ports:
          - 5432:5432
        options: --health-cmd pg_isready --health-interval 2s --health-retries 30
    env:
      SERVER_URL: postgresql://postgres:postgres@localhost:5432/postgres
      DATABASE_URL: postgresql://postgres:postgres@localhost:5432/shop
    steps:
      - uses: CasHil/doubletake/action@v0.5.0
        with:
          build: >-
            psql "$SERVER_URL" -c 'DROP DATABASE IF EXISTS shop WITH (FORCE)' -c 'CREATE DATABASE shop'
            && npm ci && npm run build && npm run db:migrate && npm run db:seed
          start: npm start
```

- **MySQL** is already on the machine, but isn't running. Start it in a step before Doubletake with
  `sudo systemctl start mysql`. The user and the password are both `root`, and the host is
  `127.0.0.1`.
- **Redis** is another service, with `image: redis:8` and the port `6379:6379`. If your app keeps
  logins or saved pages in it, start `build` with
  `echo FLUSHALL > /dev/tcp/localhost/6379 &&`.
- **Give both branches the same data.** Random names or today's time in a seed script make every
  page under [`pages`](recorder.md#see-what-else-changed) look changed.
