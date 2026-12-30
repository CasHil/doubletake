import assert from 'node:assert/strict';
import test from 'node:test';
import { withBrowser } from '../browser/launch.ts';
import { steadyLines, readVisibleLines } from './page-text.ts';

const FAR = '<p style="margin-top:1500px">FAR</p>';
const SKIP = '<a style="position:absolute;left:-9999px">SKIP</a>';
const PARKED = '<div style="position:absolute;top:0;left:110%;width:50%">PARKED</div>';
const FIXED = '<p style="margin-top:2000px"></p><p style="position:fixed;bottom:0">LOW</p>';

const LAYOUTS: Record<string, [html: string, words: string]> = {
  'the window scrolls': [FAR + SKIP, 'FAR'],
  'the body scrolls': [`<style>html, body { height: 100%; margin: 0; overflow-x: hidden }</style>${FAR}${SKIP}`, 'FAR'],
  'the body scrolls in a page that does not': [`<style>html { overflow: hidden } html, body { height: 100% } body { overflow: auto }</style>${FAR}${SKIP}`, 'FAR'],
  'a fixed shell scrolls': [`<div style="position:fixed;inset:0;overflow:auto">${FAR}</div>`, 'FAR'],
  'a page waits beside this one': [`<main style="position:relative;overflow:clip">IN${PARKED}</main>`, 'IN'],
  'a page waits in a box that hides it': [`<main style="position:relative;overflow:hidden">IN${PARKED}</main>`, 'IN'],
  'a page waits beside a body that hides it': [`<style>body { overflow-x: hidden }</style>IN${PARKED}${FAR}`, 'IN FAR'],
  'a page waits beside a page that hides it': [`<style>html { overflow-x: hidden }</style>IN${PARKED}${FAR}`, 'IN FAR'],
  'a dialog holds the scrolling for now': [`<style>html, body { overflow: hidden }</style>IN${PARKED}${FAR}`, 'IN FAR'],
  'a box without a box': [`<div style="display:contents;overflow:hidden"><p>IN</p></div><span style="overflow:hidden">SPAN</span>`, 'IN SPAN'],
  'wider than the screen': ['<p style="width:3000px;text-align:right">WIDE</p>', 'WIDE'],
  'wider than the screen, from right to left': ['<style>body { direction: rtl }</style><p style="width:3000px;text-align:left">WIDE</p>', 'WIDE'],
  'columns from right to left': ['<style>html { writing-mode: vertical-rl }</style><p style="margin-right:3000px">FAR</p>', 'FAR'],
  'a slider': ['<div dir="rtl" style="overflow-x:auto;display:flex"><p style="min-width:2000px">ONE</p><p>TWO</p></div>', 'ONE TWO'],
  'shortened with dots': ['<p style="width:50px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">A long text</p>', 'A long text'],
  'lines of code': ['<pre><span><b>npm</b> install</span>\n<span><b>npm</b> test</span></pre>', 'npm install npm test'],
  'folded away': ['<p style="height:0;overflow:hidden">GONE</p>IN', 'IN'],
  'for screen readers': ['<span style="position:absolute;width:1px;height:1px;overflow:hidden">GONE</span>IN', 'IN'],
  'a bar that stays in sight': [`<div>${FIXED}</div>`, 'LOW'],
  ...Object.fromEntries(['transform:translateY(0)', 'will-change:transform', 'contain:paint', 'filter:blur(0)'].map((style) => [`fixed text that ${style} moves along`, [`<div style="${style}">${FIXED}</div>`, 'LOW']])),
};

await test('the words of a page are those that a visitor can see or scroll to', () =>
  withBrowser(async (browser) => {
    const page = await browser.newPage();
    for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      for (const [name, [html, words]] of Object.entries(LAYOUTS)) {
        await page.setContent(`<!doctype html><body>${html}`);
        const before = await page.content();
        assert.equal((await readVisibleLines(page)).join(' '), words, name);
        assert.equal(await page.content(), before, `${name}: reading changed the page`);
      }
    }
  }));

await test('only the words that differ between two visits are left out', () => {
  const cases: [one: string[], other: string[], steady: string[]][] = [
    [['Costs $9', 'Terms'], ['Costs $9', 'Terms'], ['Costs $9', 'Terms']],
    [['Costs $9 at 12:31', 'Terms'], ['Costs $9 at 12:32', 'Terms'], ['Costs $9 at …', 'Terms']],
    [['Tip: keep it as simple as you can', 'Terms'], ['Love what you make, it shows', 'Terms'], ['…', 'Terms']],
    [['Top', 'Ad one', 'Costs $9'], ['Top', 'Ad two', 'and more', 'Costs $9'], ['Top', '…', 'Costs $9']],
    [['Top', 'Costs $9'], ['Top', 'Ad', 'Costs $9'], ['Top', '…', 'Costs $9']],
  ];
  for (const [one, other, steady] of cases) assert.deepEqual([steadyLines(one, other), steadyLines(other, one)], [steady, steady]);
});
