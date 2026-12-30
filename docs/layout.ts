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
  under: Heading[];
}

export interface Assets {
  fonts: string[];
  style: string;
  script: string;
}

interface Layout {
  assets: Assets;
  page: Page;
  groups: Group[];
  title: string;
  opening: string;
  content: string;
  headings: Heading[];
}

const SITE = 'https://doubletake.cashil.dev';
const REPOSITORY = 'https://github.com/CasHil/doubletake';
const PRIVACY = 'https://cashil.dev/privacy';
const HEADINGS_WORTH_A_LIST = 3;

const eyes = (box: string): string => `<svg class="eyes" viewBox="${box}" aria-hidden="true"><rect x="16" y="26" width="32" height="48" rx="12"/><rect x="52" y="26" width="32" height="48" rx="12"/><g class="pupils"><circle cx="37" cy="50" r="7"/><circle cx="73" cy="50" r="7"/></g></svg>`;
const LOGO = eyes('0 0 100 100');
const WHOLE = eyes('16 26 68 48');
const PEEKING = eyes('16 26 68 34');

export const addressOf = (slug: string): string => (slug === 'index' ? './' : slug);

const link = (page: Page, current: Page, place: number): string =>
  `<li style="--place: ${place}"><a href="${addressOf(page.slug)}"${page === current ? ' aria-current="page"' : ''}>${page.nav}</a></li>`;

function menu(groups: Group[], current: Page): string {
  let place = 0;
  const lists = groups.map(({ title, pages }) => {
    const heading = `<h2 style="--place: ${place++}">${title}</h2>`;
    return `${heading}\n<ul>\n${pages.map((page) => link(page, current, place++)).join('\n')}\n</ul>`;
  });
  return `${lists.join('\n')}\n<p class="elsewhere" style="--place: ${place}"><a href="${REPOSITORY}">GitHub</a></p>`;
}

const elsewhere = `<p class="links"><a href="${REPOSITORY}">GitHub</a> <a href="new">What's new</a> <a href="security">Security and limits</a> <a href="${PRIVACY}">Privacy</a></p>`;

function onward(page: Page, groups: Group[]): string {
  const pages = groups.flatMap((group) => group.pages);
  const place = pages.indexOf(page);
  const next = pages[place + 1];
  const previous = place > 0 ? pages[place - 1] : undefined;
  const forward = place < 0 || next === undefined ? '' : `<a class="next" href="${addressOf(next.slug)}"><span class="where">Next</span> <span class="title">${next.nav}</span> <span class="about">${next.about}</span>${PEEKING}</a>`;
  const back = previous === undefined ? '' : `<a class="previous" href="${addressOf(previous.slug)}"><span class="where">Previous</span> ${previous.nav}</a>`;
  return `<footer class="onward">\n${forward}\n${back}\n${elsewhere}\n</footer>`;
}

const listOf = (headings: Heading[]): string =>
  `<ul>\n${headings.map(({ id, text, under }) => `<li><a href="#${id}">${text}</a>${under.length > 0 ? `\n${listOf(under)}` : ''}</li>`).join('\n')}\n</ul>`;

function contents(headings: Heading[]): string {
  if (headings.length < HEADINGS_WORTH_A_LIST) return '';
  const kind = headings.some(({ under }) => under.length > 0) ? 'levels' : 'flat';
  return `<details class="contents ${kind}"><summary>On this page</summary>\n${listOf(headings)}\n</details>
<aside class="${kind}" aria-label="On this page">\n<h2>On this page</h2>\n${listOf(headings)}\n</aside>`;
}

function head(page: Page, title: string, { fonts, style, script }: Assets): string {
  const full = page.slug === 'index' ? `Doubletake: ${title.toLowerCase()}` : `${title} · Doubletake`;
  const address = `${SITE}/${page.slug === 'index' ? '' : page.slug}`;
  return `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#1d4f91" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#143a6e" media="(prefers-color-scheme: dark)">
<title>${full}</title>
<meta name="description" content="${page.about}">
<link rel="canonical" href="${address}">
<meta property="og:title" content="${full}">
<meta property="og:description" content="${page.about}">
<meta property="og:url" content="${address}">
<meta property="og:image" content="${SITE}/images/social.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="icon.svg" type="image/svg+xml">
${fonts.map((font) => `<link rel="preload" href="${font}" as="font" type="font/woff2" crossorigin>`).join('\n')}
<link rel="stylesheet" href="${style}">
<script type="module" src="${script}"></script>`;
}

const marked = (current: boolean): string => (current ? ' aria-current="true"' : '');

function shortcuts({ slug }: Page): string {
  const isGuide = !['index', 'demos', '404'].includes(slug);
  return `<div class="shortcuts">
<a href="start"${marked(isGuide)}>Docs</a>
<a href="demos"${marked(slug === 'demos')}>Demos</a>
<a href="${REPOSITORY}">GitHub</a>
</div>`;
}

export const layout = ({ assets, page, groups, title, opening, content, headings }: Layout): string => `<!doctype html>
<html lang="en">
<head>
${head(page, title, assets)}
</head>
<body class="${page.slug === 'index' ? 'home' : 'guide'}">
<a class="skip" href="#content">Skip to content</a>
<header>
<a class="name" href="./">${LOGO}Doubletake</a>
${shortcuts(page)}
<button type="button" popovertarget="menu"><span class="label"><span class="closed">Menu</span><span class="open">Close</span></span><span class="bars"></span></button>
</header>
<div class="page">
<nav id="menu" popover aria-label="Pages">
<div class="entries">
${menu(groups, page)}
</div>
</nav>
<main id="content">
<div class="opening">
${opening}
${page.slug === 'index' ? WHOLE : PEEKING}
</div>
${page.slug === 'index' ? '' : contents(headings)}
<div class="text">
${content}
</div>
</main>
</div>
${onward(page, groups)}
</body>
</html>
`;
