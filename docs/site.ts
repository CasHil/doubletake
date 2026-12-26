import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Marked } from 'marked';
import { layout, type Page } from './layout.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

export const pages: Page[] = [
  { slug: 'index', nav: 'Home' },
  { slug: 'demos', nav: 'Demos' },
  { slug: 'start', nav: 'Get started' },
  { slug: 'apps', nav: 'Your kind of app' },
  { slug: 'criteria', nav: 'Writing criteria' },
  { slug: 'recorder', nav: 'The recorder' },
  { slug: 'keep', nav: 'Make a Playwright test' },
  { slug: 'review', nav: 'The review app' },
  { slug: 'verdicts', nav: 'Verdicts' },
  { slug: 'security', nav: 'Security and limits' },
];

const source = (slug: string): string => readFileSync(join(here, 'pages', `${slug}.md`), 'utf8');

const anchor = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const markdown = new Marked({
  renderer: {
    heading({ tokens, depth, text }) {
      return `<h${depth} id="${anchor(text)}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
    },
  },
  walkTokens(token) {
    if (token.type === 'link') token['href'] = String(token['href']).replace(/^([a-z-]+)\.md(?=#|$)/, '$1.html');
  },
});

function render(page: Page): string {
  const text = source(page.slug);
  const title = /^# (.+)$/m.exec(text)?.[1];
  if (title === undefined) throw new Error(`docs/pages/${page.slug}.md needs a "# title".`);
  const content = markdown.parse(text, { async: false }).replaceAll('<pre>', '<pre tabindex="0">');
  return layout({ page, pages, title, content });
}

export function build(out: string): void {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const asset of ['style.css', 'images']) cpSync(join(here, asset), join(out, asset), { recursive: true });
  for (const page of pages) writeFileSync(join(out, `${page.slug}.html`), render(page));
}
