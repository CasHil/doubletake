import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

const PIXEL = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="teal"/></svg>';

const SONG = Buffer.alloc(44 + 8000 * 60, 128);
SONG.write('RIFF');
SONG.writeUInt32LE(SONG.length - 8, 4);
SONG.write('WAVEfmt ', 8);
[[16, 16, 4], [1, 20, 2], [1, 22, 2], [8000, 24, 4], [8000, 28, 4], [1, 32, 2], [8, 34, 2]].forEach(([value = 0, at = 0, size = 0]) => SONG.writeUIntLE(value, at, size));
SONG.write('data', 36);
SONG.writeUInt32LE(SONG.length - 44, 40);

const layout = (body: string): string => `<!doctype html>
<meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Fixture</title>
<style>
  :root { color-scheme: light dark; font: 20px/1.5 system-ui, sans-serif }
  body { margin: 0; padding: 140px 40px 40px }
  .dark { background: #111; color: #eee }
</style>
<body>${body}</body>`;

const home = (changed: boolean): string => layout(`
  <h1>Share this page</h1>
  <button id="copy">Copy</button> <output id="answer"></output>
  <p><label>Search <input id="search"></label> <span id="found"></span></p>
  <p id="language"></p>
  <img src="/hero-${changed ? 'new' : 'old'}.svg" alt="">
  <p style="margin-top:1200px">Get in touch</p>
  <script>
    copy.onclick = () => setTimeout(() => { answer.textContent = '${changed ? 'Copied' : ''}'; }, 200);
    search.onkeydown = (e) => { if (e.key === 'Enter') found.textContent = 'Results for ' + search.value; };
    language.textContent = 'Language: ' + navigator.language + ', ' + (matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'day');
    if (localStorage.theme === 'dark') document.body.classList.add('dark');
    if (localStorage.theme) language.textContent += ', stored ' + localStorage.theme;
  </script>`);

const plan = (changed: boolean): string => Array.from({ length: 60 }, (_, i) => {
  const added = changed && i === 20 ? '<p>A new paragraph pushes everything below it down.</p>' : '';
  return `${added}<p>Step ${i}, ${changed && i === 50 ? 'slides' : 'slide'} ${i + 3} to ${i + 5}</p>`;
}).join('');

const beside = (changed: boolean): string => layout(`
  <main style="position:relative;overflow:clip">
    <h1>Work</h1><select><option>Dutch</option></select>
    ${changed ? '<section style="position:absolute;top:0;left:110%;width:100%"><h1>Education</h1><p>Parked beside the page</p></section>' : ''}
  </main>
  <div style="overflow:hidden;height:60px"><div style="overflow:auto;height:60px"><p>Terms</p><p style="margin-top:200px">${changed ? 'New' : 'Old'} terms</p></div></div>
  <a href="#" style="position:absolute;left:-9999px">${changed ? 'Skip' : 'Jump'} to the text</a>
  <p>Read more <span style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)">${changed ? 'opens' : 'goes to'} a new tab</span></p>
  <aside style="position:fixed;right:0;top:0;transform:translateX(100%)">${changed ? 'New' : 'Old'} menu</aside>
  <div style="transform:translateY(0)"><p style="margin-top:2000px"></p><p style="position:fixed;bottom:0">${changed ? 'Privacy' : 'Contact'}</p></div>`);

const far = (changed: boolean): string => layout(`
  <button onclick="document.querySelector('dialog').showModal()">Export</button>
  <dialog style="width:760px;height:560px"><h1>Export image</h1><p style="text-align:right;margin-top:300px">${changed ? '1260 px' : '840 px'}</p></dialog>
  <div role="dialog" style="position:fixed;inset:0;visibility:hidden"><div style="visibility:visible;position:absolute;right:0;bottom:0;width:300px;height:200px"><p>Chat</p></div></div>
  <aside role="dialog" style="position:fixed;top:0;right:0;width:480px;height:100vh;pointer-events:none"><p style="margin-top:300px">Filters</p></aside>
  <table style="width:100%;margin-top:9000px"><tr><td>Task 7</td><td style="text-align:right">${changed ? 'Done' : 'Open'}</td></tr></table>`);

const account = (cookie = ''): string => layout(cookie.includes('session=1') ? '<h1>Your account</h1>' : '<h1>Sign in</h1>');

const visits = new Map<string, number>();

function countVisit(path: string): number {
  const count = (visits.get(path) ?? 0) + 1;
  visits.set(path, count);
  return count;
}

const isFirstVisit = (path: string): boolean => countVisit(path) === 1;

let items = 0;

function addItem(): string {
  items += 1;
  return layout('<h1>Added</h1>');
}

const PAGES = new Map<string, (changed: boolean, request: IncomingMessage) => string | null>(Object.entries({
  '/': home,
  '/banner': (changed) => layout(`<header style="position:absolute;inset:0 0 auto;height:80px;background:${changed ? 'teal' : 'navy'}">Free delivery</header>`),
  '/no-words': (changed) => layout(`<h1>${changed ? 'New' : 'Old'}</h1><script>String.prototype.matchAll = () => { throw new Error('No words'); };</script>`),
  '/overflows': (changed) => layout(`<p style="width:${changed ? 2400 : 200}px;text-align:right">Total</p>`),
  '/pricing': (changed) => (changed ? layout('<h1>Prices</h1>') : null),
  '/account': (_changed, request) => account(request.headers.cookie),
  '/ask': () => layout(`<button onclick="answer.textContent = confirm('Cancel this rental?') ? 'It is cancelled' : 'It stays'">Cancel</button><p id="answer"></p>`),
  '/late': () => layout(`<button onclick="setTimeout(() => confirm('Delete it?'), 700)">Delete</button>`),
  '/name': () => layout(`<button onclick="saved.textContent = prompt('Name?', 'Untitled')">Name</button><p id="saved"></p>`),
  '/draft': () => layout('<p id="draft"></p><script>draft.textContent = confirm("Restore your draft?") ? "It is restored" : "It is gone"</script>'),
  '/far': far,
  '/restless': () => layout(`<div style="height:3000px;background:rgb(${countVisit('/restless') * 50 % 251}, 9, 9)">Restless</div>`),
  '/updated': (changed) => layout(`<p>Updated at <b>${Math.random().toFixed(9)}</b> today</p><h1 style="color:${changed ? 'red' : 'blue'}">All systems work</h1>`),
  '/chart': () => layout(`<h1>Costs</h1><div id="bar" style="width:40px;background:green"></div><script>const start = performance.now() + ${Math.random() * 200};
    const grow = () => { const share = Math.min(1, Math.max(0, (performance.now() - start) / 2500)); bar.style.cssText += ';margin-top:' + (400 - 400 * share) + 'px;height:' + 400 * share + 'px'; if (share < 1) requestAnimationFrame(grow); }; grow();</script>`),
  '/updated-lower': (changed) => layout(`<h1>All systems work</h1>${changed ? '<div style="margin-left:60px;width:70px;height:14px;background:red"></div>' : ''}<div style="font:14px/14px monospace">Updated at ${Math.random().toFixed(9)}</div>`),
  '/updated-length': () => layout(`<h1>Tip</h1><p>${'x'.repeat(3 + countVisit('/updated-length') * 5 % 28)}</p><p>All systems work</p>`),
  '/updated-alone': () => layout(`<h1>All systems work</h1><p>Updated at ${Math.random().toFixed(9)}</p>`),
  '/ticks': () => layout('<h1>Time</h1><p id="clock"></p><script>setInterval(() => { clock.textContent = performance.now(); }, 50)</script>'),
  '/settles': () => layout(`<h1>${isFirstVisit('/settles') ? 'Warming up' : 'Ready'}</h1>`),
  '/stumbles': () => layout('<h1>Ready</h1>'),
  '/song': () => layout('<h1>Listen</h1><audio controls preload="metadata" src="/song.wav"></audio>'),
  '/beside': beside,
  '/long': (changed) => layout(plan(changed)),
  '/inner': (changed) => layout(`<div style="position:fixed;inset:0;overflow:auto">${plan(changed)}</div>`),
  '/keys': () => layout('<label>Find <input onkeyup="found.textContent = `Results for ${value}`"></label><p id="found"></p>'),
  '/form': () => layout(`<button onclick="pressed.textContent = 'Button pressed'">Find</button> <label>Find <input value="old"></label>
    <input placeholder="Your name"> <label>Due <input type="date"></label>
    <label>Size <select><option>Small</option><option>Large</option></select></label>
    <div contenteditable aria-label="Note">old note</div><button>Colour</button><p id="said"></p><p id="pressed"></p>
    <script>oninput = () => { said.textContent = [...document.querySelectorAll('input, select')].map(({ value }) => value).join(', '); };</script>`),
  '/shell': (changed) => layout(`<div style="position:fixed;inset:0;overflow:auto"><p style="margin-top:2000px">Costs $${changed ? 99 : 9}, order ${Math.random()}</p><p>Visit ${Math.random()}</p></div>`),
  '/reveal': (changed) => layout(`<p style="margin-top:3000px;opacity:0" id="low">Low</p><script>new IntersectionObserver(([seen]) => { if (seen.isIntersecting) { low.style = 'margin-top:3000px;color:${changed ? 'red' : 'blue'}'; } }).observe(low)</script>`),
  '/slow-news': (changed) => layout(`<p id="news">News</p><script>fetch('/slowly').then((r) => r.text()).then((text) => { news.textContent = text + '${changed ? '!' : ''}'; })</script>`),
  '/travel': () => layout(`<label>Country <select onchange="setTimeout(() => { city.innerHTML = '<option>Paris</option><option>Lyon</option>'; }, 1500)"><option>-</option><option>France</option></select></label>
    <label>City <select id="city" onchange="said.textContent = 'To ' + value"></select></label><p id="said"></p>`),
  '/items': () => layout(`<h1>Items: ${items}</h1>`),
  '/items/add': addItem,
  '/slow-start': (changed) => layout(`<p id="tea">Loading your tea…</p><script>setTimeout(() => { tea.textContent = '${changed ? 'Oolong' : 'Assam'}'; }, 6000)</script>`),
  '/drawer': (changed) => layout(`<p id="tea">Loading...</p><div id="drawer" style="height:0;overflow:hidden"><p>Costs $${changed ? 99 : 9}</p></div><div style="height:2000px"></div>
    <script>setTimeout(() => { tea.textContent = 'Tea'; }, 2000); addEventListener('scroll', () => { drawer.style.height = 'auto'; })</script>`),
  '/shop': (changed) => layout(`<p id="hold">Loading...</p><script>setTimeout(() => {
    hold.outerHTML = '<div style="height:2000px">Shop</div><p id="price">Loading...</p>';
    new IntersectionObserver(([seen]) => { if (seen.isIntersecting) setTimeout(() => { price.textContent = 'Costs $${changed ? 99 : 9}'; }, 500); }).observe(price);
  }, 1000)</script>`),
  '/never-ready': () => layout('<h1>Tea</h1><p>Loading...</p>'),
  '/session': () => layout('<h1>Checking your session</h1><script>fetch("/slowly").then(() => { location.href = "/away" + location.search; })</script>'),
  '/report': () => layout(`<button onclick="fetch('/slower').then((r) => r.text()).then((text) => { news.textContent = text; })">Load</button><p id="news">Old news</p>`),
  '/blank-at-first': () => '<body><script>fetch("/slowly").then(() => fetch("/slower")).then((r) => r.text()).then((text) => { document.body.append(text); })</script></body>',
  '/reports': () => layout(`<a href="/slow-report">Open report</a><form action="/slow-report"><button>Make report</button></form>`),
  '/off-at-first': () => layout(`<button disabled onclick="said.textContent = 'Saved'">Save</button><label>Name <input disabled oninput="said.textContent = 'Hello ' + value"></label><p id="said"></p>
    <script>fetch('/slowly').then(() => fetch('/slower')).then(() => { for (const el of document.querySelectorAll('[disabled]')) el.disabled = false; })</script>`),
  '/busy-reports': () => layout(`<a href="/slow-twice">Open report</a><a href="/stuck">Open archive</a><script>setInterval(() => fetch("/slowly"), 700)</script>`),
  '/busy': () => layout('<h1>Busy</h1><script>setInterval(() => fetch("/slowly"), 700)</script>'),
  '/leaves': () => layout('<a href="/slow-head">Home</a>'),
  '/lazy-frame': () => layout('<h1>Home</h1><div style="height:9000px"></div><iframe loading="lazy" src="/items"></iframe>'),
  '/framed': (changed) => layout(`<button onclick="${changed ? 'banner.remove()' : ''}">Dismiss</button><iframe id="banner" srcdoc="<p>Old banner</p>"></iframe>`),
  '/empty': () => layout(''),
  '/deletes': () => layout('<h1>Orders</h1><button onclick="fetch(\'/drop\')">Delete</button><a id="members">Members</a><script>members.href = "/away" + location.search</script>'),
  '/waiting': () => layout('<h1>Inbox</h1><p id="news"></p><script>fetch(location.search.slice(1)).then((answer) => answer.text()).then((text) => { news.textContent = text; })</script>'),
  '/cut-off': () => layout('<h1>Orders</h1><script>fetch("/drop")</script>'),
  '/freeze': () => layout('<button onclick="for (;;);">Freeze</button>'),
}));

const ERRORS: Record<string, number> = { '/broken': 500, '/private': 401 };

type Answer = (request: IncomingMessage, response: ServerResponse) => void;

const BARE = new Map<string, Answer>(Object.entries<Answer>({
  '/away': (request, response) => { response.writeHead(302, { location: request.url?.split('?to=')[1] ?? '/' }).end(); },
  '/hang': () => undefined,
  '/stream': (_request, response) => { response.writeHead(200, { 'content-type': 'text/event-stream' }).write('data: 1\n\n'); },
  '/company': (request, response) => {
    if (request.headers.cookie?.includes('session=1')) response.writeHead(200, { 'content-type': 'text/html' }).end(layout('<h1>Your account</h1>'));
    else response.writeHead(302, { location: request.url?.split('?to=')[1] ?? '/' }).end();
  },
  '/drop': (request) => { request.socket.destroy(); },
  '/slower': (_request, response) => { setTimeout(() => response.end('Slower news'), 7000); },
  '/slow-report': (_request, response) => { setTimeout(() => response.setHeader('content-type', 'text/html').end('<h1>Your report</h1>'), 7000); },
  '/slow-form': (_request, response) => { setTimeout(() => response.setHeader('content-type', 'text/html').end('<input autofocus oninput="said.textContent = value"><p id="said"></p>'), 7000); },
  '/slow-twice': (_request, response) => { setTimeout(() => response.setHeader('content-type', 'text/html').end('<head><script src="/slower"></script></head><body><p>Your report</p><a href="/leaves">Open report</a></body>'), 7000); },
  '/stuck': (_request, response) => { setTimeout(() => response.setHeader('content-type', 'text/html').end('<head><script src="/hang"></script></head><body><p>Your archive</p></body>'), 7000); },
  '/slow-head': (_request, response) => { response.setHeader('content-type', 'text/html').end('<head><script src="/slowly"></script></head><body><p>Welcome back</p></body>'); },
  '/slowly': (_request, response) => { setTimeout(() => response.end('Slow news'), 4500); },
}));

function bareFor(path: string): Answer | undefined {
  if (path.endsWith('.svg')) return (_request, response) => { response.writeHead(200, { 'content-type': 'image/svg+xml' }).end(PIXEL); };
  if (path.endsWith('.wav')) return (_request, response) => { response.writeHead(200, { 'content-type': 'audio/wav', connection: 'close', 'content-length': SONG.length }).end(SONG); };
  return BARE.get(path);
}

function statusOf(path: string, page: string | null): number {
  if (path === '/stumbles' && isFirstVisit(path)) return 500;
  return ERRORS[path] ?? (page === null ? 404 : 200);
}

function answer(changed: boolean, request: IncomingMessage, response: ServerResponse): void {
  const path = (request.url ?? '/').split('?')[0] ?? '/';
  const bare = bareFor(path);
  if (typeof bare === 'function') {
    bare(request, response);
    return;
  }
  const render = PAGES.get(path);
  const page = typeof render === 'function' ? render(changed, request) : null;
  response.writeHead(statusOf(path, page), { 'content-type': 'text/html' }).end(page ?? layout('<h1>Not found</h1>'));
}

function portOf(server: Server): number {
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('The fixture app has no port.');
  return address.port;
}

export async function serve(changed: boolean, port = 0): Promise<Server> {
  const server = createServer((request, response) => answer(changed, request, response));
  await new Promise<void>((resolve) => { server.listen(port, '127.0.0.1', resolve); });
  return server;
}

export async function withApp(changed: boolean, use: (origin: string) => Promise<void>): Promise<void> {
  const server = await serve(changed);
  try {
    await use(`http://127.0.0.1:${portOf(server)}`);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}
