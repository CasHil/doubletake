import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { page } from './page.ts';

const FILES = new Map([
  ['/style.css', 'text/css; charset=utf-8'],
  ['/display.woff2', 'font/woff2'],
  ['/text.woff2', 'font/woff2'],
]);

const server = createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  const type = FILES.get(url.pathname);
  if (type !== undefined) {
    response.writeHead(200, { 'content-type': type }).end(readFileSync(new URL(`.${url.pathname}`, import.meta.url)));
  } else if (url.pathname === '/') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page());
  } else {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found');
  }
});

server.listen(Number(process.env['PORT'] ?? 3000), () => {
  const address = server.address();
  if (address !== null && typeof address === 'object') console.log(`http://localhost:${address.port}`);
});
