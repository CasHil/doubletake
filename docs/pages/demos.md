# Demos on real apps

Six open-source apps, each with a small change. Doubletake played the criterion on the app before
the change and after it. These are its clips.

The changes are examples, made on a copy of each app. They aren't part of these projects, and the
projects have nothing to do with Doubletake.

## Elk: see what you voted

TypeScript with Nuxt, [on GitHub](https://github.com/elk-zone/elk). Elk reads its posts from a Mastodon server, so a
small pretend one runs next to it.

```md
## Criteria

1. **After voting, the poll says which option was yours**
   Given /home
   - When click "Spaces"
   - And click "Vote"
   - Then see "Your vote"
```

<figure class="takes">
<figcaption><b>Before.</b> The poll shows the result, but not your own vote.</figcaption>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/CasHil/doubletake/be63a363422ff7f93e87aa782469369dd5c5bcf2/in-step/elk-still.webp"><img src="https://raw.githubusercontent.com/CasHil/doubletake/be63a363422ff7f93e87aa782469369dd5c5bcf2/in-step/elk.webp" width="1176" height="1944" loading="lazy" alt="Before: Someone votes for Spaces and sees the result. The clip ends on: Expected to see &quot;Your vote&quot;, but it isn't on the page. After: Someone votes for Spaces, and that option now says Your vote. The clip ends on a tick."></picture>
<figcaption><b>After.</b> A mark says which option was yours.</figcaption>
</figure>

## eShopOnWeb: search the products

C# with ASP.NET and Blazor, [on GitHub](https://github.com/NimblePros/eShopOnWeb).

```md
## Criteria

1. **Searching the admin catalog shows only the products that match**
   Given /admin
   - When type "mug" into "Search products"
   - Then see "Cup<T> White Mug"
   - And not see "Roslyn Red Sheet"
```

<figure class="takes">
<figcaption><b>Before.</b> There is no search field, so the criterion fails.</figcaption>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/CasHil/doubletake/be63a363422ff7f93e87aa782469369dd5c5bcf2/in-step/eshop-still.webp"><img src="https://raw.githubusercontent.com/CasHil/doubletake/be63a363422ff7f93e87aa782469369dd5c5bcf2/in-step/eshop.webp" width="1280" height="1972" loading="lazy" alt="Before: The product list in the admin area. The clip ends on: Nothing on the page says &quot;Search products&quot;. After: Someone types mug into the search field, and two mugs are left. The clip ends on a tick."></picture>
<figcaption><b>After.</b> Only the two mugs are left, so it holds.</figcaption>
</figure>

## Umami: read the chart as a table

TypeScript with Next.js and PostgreSQL, [on GitHub](https://github.com/umami-software/umami). The seed script makes up new visitors for every
recording, so the numbers differ.

```md
## Criteria

1. **The chart can be read as a table**
   Given /websites
   - When click "Demo SaaS"
   - And click "Show as table"
   - Then see "Period"
   - And see "Show as chart"
```

<figure class="takes">
<figcaption><b>Before.</b> The chart has no table.</figcaption>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/CasHil/doubletake/be63a363422ff7f93e87aa782469369dd5c5bcf2/in-step/umami-still.webp"><img src="https://raw.githubusercontent.com/CasHil/doubletake/be63a363422ff7f93e87aa782469369dd5c5bcf2/in-step/umami.webp" width="1280" height="1388" loading="lazy" alt="Before: The statistics of a website with a bar chart. The clip ends on: Nothing on the page says &quot;Show as table&quot;. After: A click on Show as table turns the chart into a table with visitors and views per hour. The clip ends on a tick."></picture>
<figcaption><b>After.</b> A button shows the same numbers as a table.</figcaption>
</figure>

## shadcn-svelte: choose a theme

TypeScript with SvelteKit, [on GitHub](https://github.com/huntabyte/shadcn-svelte).

```md
## Criteria

1. **The theme button lets you choose dark, and go back to the system setting**
   Given /
   - When click "Toggle theme"
   - And click "Dark"
   - And click "Toggle theme"
   - Then see "System"
```

<figure class="takes">
<figcaption><b>Before.</b> The button only flips between light and dark.</figcaption>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/CasHil/doubletake/be63a363422ff7f93e87aa782469369dd5c5bcf2/in-step/shadcn-svelte-still.webp"><img src="https://raw.githubusercontent.com/CasHil/doubletake/be63a363422ff7f93e87aa782469369dd5c5bcf2/in-step/shadcn-svelte.webp" width="1280" height="1376" loading="lazy" alt="Before: A click on the theme button turns the page dark, without a menu. The clip ends on: Nothing on the page says &quot;Dark&quot;. After: The theme button opens a menu, and a click on Dark turns the page dark. The clip ends on a tick."></picture>
<figcaption><b>After.</b> The button opens a menu with Light, Dark and System.</figcaption>
</figure>

## Gitea: see the address of a new repository

Go, [on GitHub](https://github.com/go-gitea/gitea).

```md
## Criteria

1. **The new repository form shows the address while you type the name**
   Given /repo/create
   - When type "tea-list" into "Repository Name"
   - Then see "Your repository will be available at"
```

<figure class="takes">
<figcaption><b>Before.</b> Typing a name changes nothing else on the form.</figcaption>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/CasHil/doubletake/be63a363422ff7f93e87aa782469369dd5c5bcf2/in-step/gitea-still.webp"><img src="https://raw.githubusercontent.com/CasHil/doubletake/be63a363422ff7f93e87aa782469369dd5c5bcf2/in-step/gitea.webp" width="1040" height="1904" loading="lazy" alt="Before: Someone types tea-list as the repository name. The clip ends on: Expected to see &quot;Your repository will be available at&quot;, but it isn't on the page. After: Someone types tea-list, and the form says: Your repository will be available at demo-admin/tea-list. The clip ends on a tick."></picture>
<figcaption><b>After.</b> The address appears under the name.</figcaption>
</figure>

## Healthchecks: clear the filters

Python with Django, [on GitHub](https://github.com/healthchecks/healthchecks). The clips start logged in, with
[a setup script](recorder.md#logins-and-stored-settings).

```md
## Criteria

1. **Clear Filters brings all checks back**
   Given /projects/11111111-1111-4111-8111-111111111111/checks/
   - When click "db"
   - And click "mail"
   - And see "no matching checks found"
   - And click "Clear Filters"
   - Then see "Nightly Backup"
   - And see "Send Invoices"
   - And not see "no matching checks found"
```

<figure class="takes">
<figcaption><b>Before.</b> Two filters leave an empty list, and nothing offers to clear them.</figcaption>
<picture><source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/CasHil/doubletake/be63a363422ff7f93e87aa782469369dd5c5bcf2/in-step/healthchecks-still.webp"><img src="https://raw.githubusercontent.com/CasHil/doubletake/be63a363422ff7f93e87aa782469369dd5c5bcf2/in-step/healthchecks.webp" width="1280" height="1972" loading="lazy" alt="Before: Two filters are on and the page says: no matching checks found. The clip ends on: Nothing on the page says &quot;Clear Filters&quot;. After: A click on Clear Filters brings back the list with three checks. The clip ends on a tick."></picture>
<figcaption><b>After.</b> One click brings all checks back.</figcaption>
</figure>

For the settings, see [your kind of app](apps.md).
