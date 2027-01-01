import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { Marked } from 'marked';
import { codeBlock, inlineCode } from './code.ts';
import { gallery, withCriteriaOfChoice } from './gallery.ts';
import { addressOf, layout, type Assets, type Group, type Heading, type Page } from './layout.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const FONTS = {
  parkinsans: import.meta.resolve('@fontsource-variable/parkinsans'),
  'hanken-grotesk': import.meta.resolve('@fontsource-variable/hanken-grotesk'),
  'jetbrains-mono': import.meta.resolve('@fontsource-variable/jetbrains-mono'),
};

const HEADERS = `/*
  Cache-Control: public, max-age=600
/assets/*
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable
`;

const groups: Group[] = [
  {
    title: 'Start here',
    pages: [
      { slug: 'index', nav: 'Home', about: 'A GitHub Action that films your web app before and after a pull request, and puts one clip with before next to after in a comment.' },
      { slug: 'start', nav: 'Get started', about: 'Add Doubletake to your repository and see the first clip of your own app.' },
      { slug: 'demos', nav: 'Demos', about: 'Doubletake on six open-source apps: the criterion, the clip before the change and the clip after it.' },
    ],
  },
  {
    title: 'Use it',
    pages: [
      { slug: 'criteria', nav: 'Writing criteria', about: 'The steps you can write in a pull request, with examples of good criteria.' },
      { slug: 'verdicts', nav: 'What a green tick means', about: 'When a criterion passes, fails or is unchecked, with clips.' },
      { slug: 'apps', nav: 'Your kind of app', about: 'Settings for Python, Ruby, Java, Go, plain HTML, monorepos, databases and more.' },
      { slug: 'recorder', nav: 'All settings', about: 'Every setting of the GitHub Action, with logins, preview addresses and page comparison.' },
      { slug: 'try', nav: 'Try it before you push', about: 'Play your criteria on your own computer, before you commit or push anything.' },
      { slug: 'video', nav: 'Make a demo video', about: 'Turn written steps into a video of your app, for a presentation or a post.' },
      { slug: 'keep', nav: 'Make a Playwright test', about: 'Turn a criterion into a Playwright test that stays in your repository.' },
      { slug: 'review', nav: 'The review app', about: 'Set up the review app: watch the clips on your phone, then merge or send back.' },
    ],
  },
  {
    title: 'Good to know',
    pages: [
      { slug: 'security', nav: 'Security and limits', about: 'What a pass protects you from, what it does not, and where your data goes.' },
      { slug: 'new', nav: "What's new", about: 'The changes you notice in each version of Doubletake.' },
    ],
  },
];

export const pages: Page[] = groups.flatMap((group) => group.pages);

const missing: Page = { slug: '404', nav: 'Not found', about: 'This page does not exist.' };

const anchor = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const markdown = new Marked({
  renderer: {
    heading({ tokens, depth, text }) {
      return `<h${depth} id="${anchor(text)}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
    },
    code: ({ text, lang }) => codeBlock(text, lang),
    codespan: ({ text }) => inlineCode(text),
  },
});

const toSiteLinks = (html: string): string =>
  html
    .replaceAll('"../images/', '"images/')
    .replace(/ href="([a-z-]+)\.md(#[^"]*)?"/g, (_, slug: string, id = '') => ` href="${addressOf(slug)}${id}"`);

const TAKES = /<figure class="takes">\n(<figcaption>.*?<\/figcaption>)\n(.*? width="(\d+)" height="(\d+)".*?)\n(<figcaption>.*?<\/figcaption>)\n<\/figure>/g;

const nextToEachOther = (html: string): string =>
  html.replace(TAKES, (...[, before = '', clip = '', width = '', height = '', after = '']: string[]) => `<div class="takes" style="--shape: ${width} / ${Number(height) / 2}; --ratio: ${(2 * Number(width) / Number(height)).toFixed(3)}">
<figure>${before}${clip}</figure>
<figure>${after}${clip.replace(/ alt="[^"]*"/, ' alt=""')}</figure>
</div>`);

function headingsIn(html: string): Heading[] {
  const top: Heading[] = [];
  for (const [, depth, id = '', text = ''] of html.matchAll(/<h([23]) id="([^"]+)">(.*?)<\/h\1>/g)) {
    const siblings = depth === '3' ? (top.at(-1)?.under ?? top) : top;
    siblings.push({ id, text, under: [] });
  }
  return top;
}

const withSteps = (html: string): string => html.replace(/(<h2 id="[^"]+">)(\d+)\. /g, '$1<span class="step">$2</span> ');

function render(page: Page, text: string, assets: Assets): string {
  const title = /^# (.+)$/m.exec(text)?.[1];
  if (title === undefined) throw new Error(`docs/pages/${page.slug}.md needs a "# title".`);
  const content = nextToEachOther(toSiteLinks(markdown.parse(text, { async: false })))
    .replaceAll('<table>', '<div class="table" tabindex="0"><table>')
    .replaceAll('</table>', '</table></div>');
  const isHome = page.slug === 'index';
  const start = isHome ? content.indexOf('<h2') : content.indexOf('</h1>') + '</h1>'.length;
  const [opening, rest] = [content.slice(0, start), withSteps(content.slice(start))];
  return layout({
    assets, page, groups, title,
    opening: isHome ? `<div class="say">\n${opening}</div>\n${gallery}` : opening,
    content: isHome ? withCriteriaOfChoice(rest) : rest,
    headings: headingsIn(content),
  });
}

function writeAsset(out: string, name: string, content: Buffer | string): string {
  const hash = createHash('sha256').update(content).digest('hex').slice(0, 10);
  const address = `assets/${name.replace('.', `-${hash}.`)}`;
  writeFileSync(join(out, address), content);
  return address;
}

function writeAssets(out: string): Assets {
  mkdirSync(join(out, 'assets'));
  const font = (name: keyof typeof FONTS): string =>
    writeAsset(out, `${name}.woff2`, readFileSync(new URL(`files/${name}-latin-wght-normal.woff2`, FONTS[name])));
  const display = font('parkinsans');
  const body = font('hanken-grotesk');
  const mono = font('jetbrains-mono');
  const css = readFileSync(join(here, 'site.css'), 'utf8')
    .replace('"parkinsans.woff2"', `"/${display}"`)
    .replace('"hanken-grotesk.woff2"', `"/${body}"`)
    .replace('"jetbrains-mono.woff2"', `"/${mono}"`);
  const [script] = buildSync({ entryPoints: [join(here, 'page.ts')], bundle: true, minify: true, format: 'esm', write: false }).outputFiles;
  if (script === undefined) throw new Error('esbuild gave no script.');
  return { fonts: [display, body], style: writeAsset(out, 'site.css', css), script: writeAsset(out, 'page.js', script.text) };
}

export function build(out: string): void {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const file of ['icon.svg', 'images']) cpSync(join(here, file), join(out, file), { recursive: true });
  writeFileSync(join(out, '_headers'), HEADERS);
  const assets = writeAssets(out);
  for (const page of pages) writeFileSync(join(out, `${page.slug}.html`), render(page, readFileSync(join(here, 'pages', `${page.slug}.md`), 'utf8'), assets));
  writeFileSync(join(out, '404.html'), render(missing, '# Page not found\n\nThe address may have changed. Start at [the home page](index.md) or [get started](start.md).\n', assets).replace('<head>', '<head>\n<base href="/">'));
}
