import { items, total } from './bill.ts';

const row = (name: string, euros: number): string => `
        <div>
          <dt>${name}</dt>
          <dd>€${euros}</dd>
        </div>`;

const bill = (): string => items.map(({ name, euros }) => row(name, euros)).join('');

export const page = (): string => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>The bill</title>
    <link rel="stylesheet" href="/style.css">
  </head>
  <body>
    <main>
      <h1>The bill</h1>
      <dl>${bill()}${row('Total', total)}
      </dl>
      <p>Tip not included</p>
    </main>
  </body>
</html>
`;
