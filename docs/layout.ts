export interface Page {
  slug: string;
  nav: string;
}

interface Layout {
  page: Page;
  pages: Page[];
  title: string;
  content: string;
}

const REPOSITORY = 'https://github.com/CasHil/doubletake';

const link = (page: Page, current: Page): string =>
  `<li><a href="${page.slug}.html"${page === current ? ' aria-current="page"' : ''}>${page.nav}</a></li>`;

function nextLink(page: Page, pages: Page[]): string {
  const next = pages[pages.indexOf(page) + 1];
  return next === undefined ? '' : `<p class="next">Next: <a href="${next.slug}.html">${next.nav}</a></p>`;
}

export const layout = ({ page, pages, title, content }: Layout): string => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light dark">
    <title>${page.slug === 'index' ? title : `${title} · Doubletake`}</title>
    <link rel="stylesheet" href="style.css">
  </head>
  <body>
    <a class="skip" href="#content">Skip to content</a>
    <header>
      <a class="name" href="index.html">Doubletake</a>
      <a href="${REPOSITORY}">GitHub</a>
    </header>
    <nav aria-label="Pages">
      <ul>
        ${pages.map((other) => link(other, page)).join('\n        ')}
      </ul>
    </nav>
    <main id="content">
${content}
${nextLink(page, pages)}
    </main>
  </body>
</html>
`;
