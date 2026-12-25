import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { choose, onlyAppIn, originOf } from './ask.ts';
import { criteriaIn } from './keep.ts';

const criterion = (n: number, title: string): string => `${n}. **${title}**\n   Given /\n   - Then see "Hello"\n`;
const ONE = criteriaIn(`## Criteria\n\n${criterion(1, 'Search')}`);
const TWO = criteriaIn(`## Criteria\n\n${criterion(1, 'Search')}${criterion(2, 'Pay')}`);
const NOTHING = { criterion: undefined, appUrl: undefined };

function person(...answers: string[]): { ask: (question: string) => Promise<string>; asked: string[] } {
  const asked: string[] = [];
  return { asked, ask: (question) => { asked.push(question); return Promise.resolve(answers.shift() ?? assert.fail(`Not expected: ${question}`)); } };
}

async function withPage(type: string, use: (origin: string) => Promise<void>): Promise<void> {
  const server = createServer((_request, response) => { response.setHeader('content-type', type).end('<p>Hello</p>'); });
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const address = server.address();
  assert.ok(address !== null && typeof address === 'object');
  try {
    await use(`http://127.0.0.1:${address.port}`);
  } finally {
    server.close();
  }
}

await test('without options it lists the criteria and asks for both', async () => {
  const { ask, asked } = person('2', 'http://localhost:4000/shop');
  assert.deepEqual(await choose(TWO, NOTHING, ask, []), { n: 2, url: 'http://localhost:4000' });
  assert.match(asked[0] ?? '', / {2}1\. Search\n {2}2\. Pay\n\nWhich one/);
  assert.match(asked[1] ?? '', /^Where is your app running\? \(such as http:\/\/localhost:3000\)/);
});

await test('a wrong answer is asked again, with the reason', async () => {
  const { ask, asked } = person('3', '', '1', '3000', 'localhost:3000');
  assert.deepEqual(await choose(TWO, NOTHING, ask, []), { n: 1, url: 'http://localhost:3000' });
  assert.match(asked[1] ?? '', /^This needs a number from 1 to 2\.\n/);
  assert.match(asked[4] ?? '', /^This needs an address/);
});

await test('it asks nothing that it knows', async () => {
  const { ask, asked } = person();
  assert.deepEqual(await choose(TWO, { criterion: '2', appUrl: 'http://localhost:1' }, ask, []), { n: 2, url: 'http://localhost:1' });
  assert.deepEqual(await choose(ONE, { criterion: undefined, appUrl: 'http://localhost:1' }, null, []), { n: 1, url: 'http://localhost:1' });
  assert.deepEqual(asked, []);
});

await test('Enter takes the app that is running, when there is one', async () => {
  await withPage('text/html', async (origin) => {
    const { ask, asked } = person('');
    assert.deepEqual(await choose(ONE, NOTHING, ask, [origin]), { n: 1, url: origin });
    assert.ok(asked[0]?.includes(`press Enter for ${origin}`));
    await withPage('text/html', async (another) => { assert.equal(await onlyAppIn([origin, another]), null); });
    await withPage('application/json', async (api) => { assert.equal(await onlyAppIn([api, origin]), origin); });
  });
});

await test('a script that leaves something out gets the list and the whole command', async () => {
  await assert.rejects(choose(TWO, NOTHING, null, []), /1\. Search\n {2}2\. Pay\n[\s\S]*to-playwright --criterion 1 --app-url http:\/\/localhost:3000$/);
  await assert.rejects(choose(TWO, { criterion: '2', appUrl: undefined }, null, []), /^Error: Say where your app is running, such as:\n\n.*--criterion 2 --app-url/);
  await assert.rejects(choose(TWO, { criterion: '0', appUrl: undefined }, null, []), /--criterion needs a number from 1 to 2/);
});

await test('an address needs a host, and keeps only its origin', () => {
  assert.equal(originOf('--app-url', 'https://example.com/shop?a=b'), 'https://example.com');
  for (const wrong of ['3000', 'example', 'ftp://localhost:3000', 'http://']) assert.throws(() => originOf('--app-url', wrong), /--app-url needs an address/);
});
