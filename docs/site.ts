import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { Marked } from 'marked';
import { codeBlock } from './code.ts';
import { addressOf, layout, type Group, type Heading, type Page } from './layout.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const FONTS = {
  parkinsans: import.meta.resolve('@fontsource-variable/parkinsans'),
  'hanken-grotesk': import.meta.resolve('@fontsource-variable/hanken-grotesk'),
  'jetbrains-mono': import.meta.resolve('@fontsource-variable/jetbrains-mono'),
};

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
  },
});

const toSiteLinks = (html: string): string =>
  html
    .replaceAll('"../images/', '"images/')
    .replace(/ href="([a-z-]+)\.md(#[^"]*)?"/g, (_, slug: string, id = '') => ` href="${addressOf(slug)}${id}"`);

const headingsIn = (html: string): Heading[] =>
  [...html.matchAll(/<h2 id="([^"]+)">(.*?)<\/h2>/g)].map(([, id = '', text = '']) => ({ id, text }));

const withSteps = (html: string): string => html.replace(/(<h2 id="[^"]+">)(\d+)\. /g, '$1<span class="step">$2</span> ');

function render(page: Page, text: string): string {
  const title = /^# (.+)$/m.exec(text)?.[1];
  if (title === undefined) throw new Error(`docs/pages/${page.slug}.md needs a "# title".`);
  const content = toSiteLinks(markdown.parse(text, { async: false }))
    .replaceAll('<table>', '<div class="table" tabindex="0"><table>')
    .replaceAll('</table>', '</table></div>');
  const start = page.slug === 'index' ? content.indexOf('<h2') : content.indexOf('</h1>') + '</h1>'.length;
  return layout({ page, groups, title, opening: content.slice(0, start), content: withSteps(content.slice(start)), headings: headingsIn(content) });
}

export function build(out: string): void {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const asset of ['site.css', 'icon.svg', 'images']) cpSync(join(here, asset), join(out, asset), { recursive: true });
  for (const [name, css] of Object.entries(FONTS)) cpSync(new URL(`files/${name}-latin-wght-normal.woff2`, css), join(out, `${name}.woff2`));
  buildSync({ entryPoints: [join(here, 'page.ts')], outfile: join(out, 'page.js'), bundle: true, minify: true, format: 'esm' });
  for (const page of pages) writeFileSync(join(out, `${page.slug}.html`), render(page, readFileSync(join(here, 'pages', `${page.slug}.md`), 'utf8')));
  writeFileSync(join(out, '404.html'), render(missing, '# This page does not exist\n\nThe address may have changed. Start at [the home page](index.md) or [get started](start.md).\n').replace('<head>', '<head>\n<base href="/">'));
}
