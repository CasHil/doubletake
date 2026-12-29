import { createServer } from 'node:http';
import type { StartApp } from '../../action/app/start.ts';

export type Feature = 'copy' | 'filter' | 'count';

interface Chair {
  name: string;
  colour: 'Green' | 'Yellow' | 'Blue';
  price: number;
}

const COLOURS: Record<Chair['colour'], string> = { Green: '#c7dbd1', Yellow: '#e8d2ad', Blue: '#c5d2ea' };
const ALL = 'All colours';
const CHAIRS: Chair[] = [
  { name: 'Linden chair', colour: 'Green', price: 249 },
  { name: 'Olm chair', colour: 'Yellow', price: 199 },
  { name: 'Birch stool', colour: 'Green', price: 89 },
  { name: 'Beech bench', colour: 'Blue', price: 329 },
  { name: 'Ash chair', colour: 'Yellow', price: 219 },
  { name: 'Pine stool', colour: 'Blue', price: 79 },
];

const STYLE = `
:root { color-scheme: light dark; --line: light-dark(#d5dad7, #3b433f); --quiet: light-dark(#5b645f, #a2aaa5) }
* { box-sizing: border-box }
body { margin: 0; background: light-dark(#fff, #16181a); color: light-dark(#1f2421, #eef1ef); font: 500 15px/1.4 Inter, system-ui, sans-serif }
a { color: inherit; text-decoration: none }
header { display: flex; align-items: center; gap: 20px; height: 48px; padding: 0 24px; border-bottom: 1px solid var(--line); font-weight: 650 }
header nav { display: flex; gap: 20px; margin-left: auto; font-weight: 500 }
main { max-width: 640px; margin: auto; padding: 14px 24px }
h1 { margin: 0; font-size: 24px; line-height: 38px; letter-spacing: -.02em; white-space: nowrap }
.top { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-bottom: 10px }
.top label { margin-left: auto }
.top span { color: light-dark(#24654b, #7cc4a4) }
button, select { height: 38px; padding: 0 14px; border: 1px solid var(--line); border-radius: 8px; background: light-dark(#fff, #212527); color: inherit; font: 600 15px Inter, system-ui, sans-serif }
button.buy { border: 0; background: #1f6b50; color: #fff }
ul { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px 16px; margin: 0; padding: 0; list-style: none }
i { display: block; height: 72px; border-radius: 6px }
li { font-weight: 600 }
li span, .soft { color: var(--quiet); font-weight: 500 }
li span { float: right }
.product { display: grid; grid-template-columns: 1fr 1.3fr; gap: 28px; align-items: start; padding-top: 12px }
.product i { height: 200px }
.product p { margin: 6px 0 }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 14px }
[role="status"] { color: light-dark(#24654b, #7cc4a4); font-weight: 650 }
#open { display: none; margin-left: auto }
#menu { display: grid; gap: 4px; padding: 8px 24px 16px; border-bottom: 1px solid var(--line); font-size: 18px }
#menu[hidden] { display: none }
#menu a { padding: 8px 0 }
@media (max-width: 500px) {
  header nav { display: none }
  #open { display: block }
  ul, .product { grid-template-columns: 1fr 1fr }
  .product { grid-template-columns: 1fr }
  .top label { margin-left: 0 }
  .top h1 { width: 100% }
  i { height: 110px }
  li span { float: none; display: block }
}`;

const cards = (chairs: Chair[]): string => `<ul>${chairs.map(({ name, colour, price }) => `<li><i style="background: ${COLOURS[colour]}"></i>${name} <span>€ ${price}</span></li>`).join('')}</ul>`;

function filterFor(chosen: string): string {
  const options = [ALL, ...Object.keys(COLOURS)].map((name) => `<option${name === chosen ? ' selected' : ''}>${name}</option>`);
  return `<label for="colour">Colour</label><select id="colour" onchange="location.search = new URLSearchParams({ colour: this.value })">${options.join('')}</select>`;
}

function listPage(title: string, chosen: string, features: Feature[]): string {
  const chairs = CHAIRS.filter(({ colour }) => chosen === ALL || colour === chosen);
  const count = features.includes('count') ? `<span>${chairs.length} chairs</span>` : '';
  return `<div class="top"><h1>${title}</h1>${count}${features.includes('filter') ? filterFor(chosen) : ''}</div>${cards(chairs)}`;
}

function productPage(features: Feature[]): string {
  const copy = features.includes('copy') ? ` onclick="document.querySelector('[role=status]').textContent = 'Link copied'"` : '';
  return `<div class="product"><i style="background: ${COLOURS.Green}"></i><div><h1>Linden chair</h1><p class="soft">Solid oak with a woven seat. Ships in three days.</p><b>€ 249</b><div class="row"><button class="buy">Add to basket</button><button${copy}>Copy link</button><span role="status"></span></div></div></div>`;
}

function contentOf({ pathname, searchParams }: URL, features: Feature[]): string {
  const chosen = searchParams.get('colour') ?? ALL;
  if (pathname === '/linden-chair') return productPage(features);
  return listPage({ '/': 'New this week', '/tables': 'Tables' }[pathname] ?? 'Chairs', chosen, features);
}

const LINKS = '<a href="/chairs">Chairs</a><a href="/tables">Tables</a><a href="/lamps">Lamps</a>';

const page = (url: URL, features: Feature[]): string => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Acme Shop</title>
<link rel="icon" href="data:,">
<style>${STYLE}</style>
<header><a href="/">Acme Shop</a><nav>${LINKS}</nav><button id="open" onclick="menu.hidden = !menu.hidden">Menu</button></header>
<div id="menu" hidden>${LINKS}</div>
<main>${contentOf(url, features)}</main>
</html>`;

export const shopWith = (features: Feature[]): StartApp => async () => {
  const server = createServer((request, response) => {
    response.setHeader('content-type', 'text/html; charset=utf-8').end(page(new URL(request.url ?? '/', 'http://localhost'), features));
  });
  await new Promise<void>((ready) => { server.listen(0, '127.0.0.1', ready); });
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('The shop has no port.');
  return { origin: `http://127.0.0.1:${address.port}`, stop: async () => { server.close(); } };
};
