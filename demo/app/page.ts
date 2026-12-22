import { teas } from './teas.ts';

const list = (): string =>
  teas
    .map(
      (tea) => `
        <li>
          <h2>${tea.name}</h2>
          <p>${tea.kind} from ${tea.origin}</p>
        </li>`,
    )
    .join('');

export const page = (): string => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>The tea shelf</title>
    <link rel="stylesheet" href="/style.css">
  </head>
  <body>
    <main>
      <h1>The tea shelf</h1>
      <p>Six teas we always have in. Most are ready in 3 minutes.</p>
      <ul>${list()}
      </ul>
    </main>
  </body>
</html>
`;
