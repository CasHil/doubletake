import { total } from './bill.ts';

export const page = (): string => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>The bill</title>
    <link rel="preload" href="/font.woff2" as="font" type="font/woff2" crossorigin>
    <link rel="stylesheet" href="/style.css">
  </head>
  <body>
    <main>
      <h1>The bill</h1>
      <p>Tip not included</p>
      <strong>€${total}</strong>
      <div class="whole"></div>
    </main>
  </body>
</html>
`;
