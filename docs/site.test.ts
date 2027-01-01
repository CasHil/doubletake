import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { codeBlock, inlineCode } from './code.ts';
import { firstPageDemos } from './first-page.ts';
import { withCriteriaOfChoice } from './gallery.ts';
import { build, pages } from './site.ts';

const out = mkdtempSync(join(tmpdir(), 'doubletake-docs-'));
build(out);
const built = new Map(
  readdirSync(out, { recursive: true, encoding: 'utf8' })
    .filter((path) => path.includes('.') || path === '_headers')
    .map((path) => [path, readFileSync(join(out, path), 'utf8')]),
);
rmSync(out, { recursive: true });
const html = (file: string): string => built.get(file) ?? '';
const files = [...pages.map((page) => `${page.slug}.html`), '404.html'];

function fileAt(address: string): string {
  if (address === './' || address === '/') return 'index.html';
  return address.includes('.') ? address : `${address}.html`;
}

function isBroken(file: string, target: string): boolean {
  const [path = '', id] = target.split('#');
  const goal = path === '' ? file : fileAt(path);
  if (!built.has(goal)) return true;
  return id !== undefined && !html(goal).includes(`id="${id}"`);
}

function brokenLinks(file: string): string[] {
  const targets = [...html(file).matchAll(/ (?:href|src|srcset)="([^"]+)"/g)].map((match) => match[1] ?? '');
  return targets.filter((target) => !target.startsWith('https://') && isBroken(file, target));
}

await test('every internal link and image goes somewhere', () => {
  for (const file of files) assert.deepEqual(brokenLinks(file), [], file);
  assert.equal(isBroken('index.html', 'missing'), true);
  assert.equal(isBroken('index.html', '#missing'), true);
});

await test('at a release, every link to a heading in the README and the changelog finds it in the docs of that version', (t) => {
  const changelog = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
  if (changelog.includes('\n## Next\n')) {
    t.skip('Until the next release, the README links to the docs of the last one.');
    return;
  }
  const links = [...`${readFileSync(new URL('../README.md', import.meta.url), 'utf8')}${changelog}`.matchAll(/docs\/pages\/([\w-]+)\.md#([\w-]+)\)/g)];
  assert.ok(links.length > 0);
  assert.deepEqual(links.filter(([, page = '', id = '']) => !html(`${page}.html`).includes(` id="${id}"`)).map(([link]) => link), []);
});

await test('files that browsers keep for a year have a hash of their content in their name', () => {
  const kept = [...built.keys()].filter((path) => path.startsWith('assets/'));
  assert.equal(kept.length, 5);
  for (const path of kept) assert.match(path, /^assets\/[a-z-]+-[0-9a-f]{10}\.(css|js|woff2)$/);
  assert.match(html('_headers'), /\/assets\/\*\n {2}! Cache-Control\n {2}Cache-Control: public, max-age=31536000, immutable/);
});

await test('the style sheet only asks for fonts that were built', () => {
  const style = [...built].find(([path]) => path.endsWith('.css'))?.[1] ?? '';
  const fonts = [...style.matchAll(/url\("\/([^"]+)"\)/g)].map((match) => match[1] ?? '');
  assert.equal(fonts.length, 3);
  for (const font of fonts) assert.ok(built.has(font), font);
});

await test('every Markdown page is in the navigation', () => {
  const written = readdirSync(new URL('pages', import.meta.url)).toSorted();
  assert.deepEqual(written, pages.map((page) => `${page.slug}.md`).toSorted());
});

await test('every page has one main heading, and no heading id twice', () => {
  for (const file of files) {
    const ids = [...html(file).matchAll(/<h[1-6] id="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(html(file).match(/<h1/g)?.length, 1, file);
    assert.equal(new Set(ids).size, ids.length, file);
  }
});

await test('code gets colours, and its text stays as it was written', () => {
  const block = codeBlock('Given /tea\n- Then see "a < b"', 'md');
  assert.match(block, /class="language">Criteria</);
  assert.match(block, /<span class="keyword">Then<\/span> see <span class="quoted">"a &lt; b"<\/span>/);
  assert.match(codeBlock('name: "a"\n\nb: 1', 'yaml'), /name<\/span>.*"a".*\n\n<span/);
  assert.match(codeBlock('## Criteria\n\nNone: only tests', 'md'), /class="title">## Criteria</);
  assert.match(codeBlock('<b>', 'text'), /<code class="language-text">&lt;b&gt;<\/code>/);
});

await test('short code in a sentence stays on one line, and long code may break', () => {
  assert.equal(inlineCode('a < b'), '<code class="whole">a &lt; b</code>');
  assert.equal(inlineCode('.github/workflows/doubletake.yml'), '<code>.github/workflows/doubletake.yml</code>');
});

await test('the menus at the sides end where the page ends, above the footer', () => {
  for (const file of files) assert.match(html(file), /<\/main>\n<\/div>\n<footer/, file);
});

await test('every page links to the privacy statement in its footer', () => {
  for (const file of files) assert.match(html(file), /<footer[\s\S]*<a href="https:\/\/cashil\.dev\/privacy">Privacy<\/a>[\s\S]*<\/footer>/, file);
});

await test('before and after are two halves of one clip, so they stay in step', () => {
  for (const file of ['demos.html', 'verdicts.html']) {
    const pairs = html(file).split('<div class="takes"').slice(1);
    assert.ok(pairs.length > 0, file);
    for (const pair of pairs) {
      const [before, after, ...rest] = [...(pair.split('\n</div>')[0] ?? '').matchAll(/<img src="([^"]+)"/g)].map(([, address]) => address);
      assert.deepEqual([after, rest], [before, []], file);
    }
    assert.doesNotMatch(html(file), /<figure class="takes">/);
  }
});

await test('the menu moves with transform and opacity only, which a phone does without painting the page again', () => {
  const css = readFileSync(join(import.meta.dirname, 'site.css'), 'utf8');
  const moves = [...css.matchAll(/^ {2,}nav[^{}]*\{[^}]*?transition: ([^;]+)/gm)].map(([, moved = '']) => moved.replaceAll(/\([^()]*(\([^()]*\))?[^()]*\)/g, ''));
  const moved = new Set(moves.flatMap((each) => each.split(',').map((one) => one.trim().split(' ')[0])));
  assert.deepEqual(moved, new Set(['display', 'overlay', 'none', 'transform', 'opacity']));
});

await test('a moving picture has a still one for people who asked for less motion', () => {
  const moving = [...built].filter(([path, content]) => path.endsWith('.webp') && content.includes('ANIM')).map(([path]) => path);
  assert.ok(moving.length > 0);
  for (const file of files) {
    const withoutStills = html(file).replace(/<picture>(<source media="\(prefers-reduced-motion: reduce\) and [^>]*>)*<source media="\(prefers-reduced-motion: reduce\)"[^>]*>.*?<\/picture>/g, '');
    assert.deepEqual(moving.filter((path) => withoutStills.includes(`"${path}"`)), [], file);
  }
});

await test('the first page shows one example, and has a preview, a clip and the criteria of every one', () => {
  const home = html('index.html');
  for (const [place, { slug, title }] of firstPageDemos.entries()) {
    const parts = [...home.matchAll(new RegExp(`<div (?:class="comment" )?data-demo="${slug}"( hidden)?>`, 'g'))].map(([, hidden]) => hidden);
    assert.deepEqual(parts, place === 0 ? [undefined, undefined] : [' hidden', ' hidden'], slug);
    assert.match(home, new RegExp(`<button type="button" value="${slug}" aria-pressed="${place === 0}"><img src="images/${slug}-preview.webp"`));
    assert.ok(home.includes(`<span class="title">1. **${title}**</span>`), title);
  }
  assert.throws(() => withCriteriaOfChoice('<p>Other criteria</p>'), /index\.md should show/);
});
