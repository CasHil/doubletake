export interface Page {
  slug: string;
  nav: string;
  about: string;
}

export interface Group {
  title: string;
  pages: Page[];
}

export interface Heading {
  id: string;
  text: string;
}

interface Layout {
  page: Page;
  groups: Group[];
  title: string;
  content: string;
  headings: Heading[];
}

const SITE = 'https://doubletake.cashil.dev';
const REPOSITORY = 'https://github.com/CasHil/doubletake';
const HEADINGS_WORTH_A_LIST = 3;

const EYES = `<svg class="eyes" viewBox="0 0 100 100" aria-hidden="true"><rect x="16" y="26" width="32" height="48" rx="12"/><rect x="52" y="26" width="32" height="48" rx="12"/><g class="pupils"><circle cx="37" cy="50" r="7"/><circle cx="73" cy="50" r="7"/></g></svg>`;

export const addressOf = (slug: string): string => (slug === 'index' ? './' : slug);

const link = (page: Page, current: Page): string =>
  `<li><a href="${addressOf(page.slug)}"${page === current ? ' aria-current="page"' : ''}>${page.nav}</a></li>`;

const menu = (groups: Group[], current: Page): string =>
  groups.map(({ title, pages }) => `<h2>${title}</h2>\n<ul>\n${pages.map((page) => link(page, current)).join('\n')}\n</ul>`).join('\n');

function nextLink(page: Page, groups: Group[]): string {
  const pages = groups.flatMap((group) => group.pages);
  const next = pages.includes(page) ? pages[pages.indexOf(page) + 1] : undefined;
  return next === undefined || page.slug === 'index' ? '' : `<p class="next"><a href="${addressOf(next.slug)}"><span>Next</span> ${next.nav}</a></p>`;
}

function contents(headings: Heading[]): string {
  if (headings.length < HEADINGS_WORTH_A_LIST) return '';
  const links = headings.map(({ id, text }) => `<li><a href="#${id}">${text}</a></li>`).join('\n');
  return `<aside aria-label="On this page">\n<h2>On this page</h2>\n<ul>\n${links}\n</ul>\n</aside>`;
}

function head(page: Page, title: string): string {
  const full = page.slug === 'index' ? `Doubletake: ${title.toLowerCase()}` : `${title} · Doubletake`;
  const address = `${SITE}/${page.slug === 'index' ? '' : page.slug}`;
  return `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${full}</title>
<meta name="description" content="${page.about}">
<link rel="canonical" href="${address}">
<meta property="og:title" content="${full}">
<meta property="og:description" content="${page.about}">
<meta property="og:url" content="${address}">
<meta property="og:image" content="${SITE}/images/social.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="style.css">
<script type="module" src="copy.js"></script>`;
}

export const layout = ({ page, groups, title, content, headings }: Layout): string => `<!doctype html>
<html lang="en">
<head>
${head(page, title)}
</head>
<body class="${page.slug === 'index' ? 'home' : 'guide'}">
<a class="skip" href="#content">Skip to content</a>
<header>
<a class="name" href="./">${EYES}Doubletake</a>
<div class="shortcuts">
<a href="start">Docs</a>
<a href="demos">Demos</a>
<a href="${REPOSITORY}">GitHub</a>
</div>
<button type="button" popovertarget="menu">Menu</button>
</header>
<nav id="menu" popover aria-label="Pages">
${menu(groups, page)}
<p class="elsewhere"><a href="${REPOSITORY}">GitHub</a></p>
</nav>
<main id="content">
${content}
${nextLink(page, groups)}
</main>
${page.slug === 'index' ? '' : contents(headings)}
</body>
</html>
`;
