import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appOn } from '../demo/app.ts';
import { fakeGitHub, fakePr } from '../demo/github.ts';
import { passing } from '../demo/results.ts';
import { clip } from './clips.ts';

const pr = fakePr({ number: 7, results: passing() });
const elsewhere = fakePr({ number: 7, repo: 'other/site', results: passing() });
const fake = fakeGitHub({ prs: [pr, elsewhere], clip: async () => new TextEncoder().encode('0123456789') });
const asked: string[] = [];
const app = appOn({ ...fake, fetcher: (url, init) => { asked.push(url); return fake.fetcher(url, init); } });
const folder = `/clips/acme/site/pr-7/${pr.sha.slice(0, 7)}`;

await test('a clip of a private repo is fetched with the token and typed by its extension', async () => {
  const response = await clip(app, `${folder}/1-after.webm`, null);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'video/webm');
  assert.equal(await response.text(), '0123456789');
  assert.match(asked.at(-1) ?? '', /\/repos\/acme\/site\/contents\/pr-7\/\w{7}\/1-after\.webm\?ref=doubletake-clips$/);
});

await test('nothing else is served: other repos, folders, branches or file types', async () => {
  const before = asked.length;
  const refused = [
    folder.replace('acme', 'other') + '/1-after.webm',
    `${folder}/results.json`,
    `${folder}/page.html`,
    `${folder}/image.svg`,
    `${folder}/../../../README.png`,
    `${folder}/%2e%2e%2fsecret.png`,
    `${folder}/x.png?ref=main`,
    '/clips/acme/site/src/abcdef1/x.png',
    '/clips/acme/site/x.png',
    `${folder}/shop/more/x.png`,
  ];
  for (const path of refused) assert.equal((await clip(app, path, null)).status, 404, path);
  assert.equal(asked.length, before);
});

const part = async (range: string): Promise<[number, string | null, string]> => {
  const response = await clip(app, `${folder}/1-after.webm`, range);
  return [response.status, response.headers.get('content-range'), await response.text()];
};

await test('part of a clip can be asked for, which Safari needs to play a video', async () => {
  assert.deepEqual(await part('bytes=0-1'), [206, 'bytes 0-1/10', '01']);
  assert.deepEqual(await part('bytes=8-'), [206, 'bytes 8-9/10', '89']);
  assert.deepEqual(await part('bytes=-3'), [206, 'bytes 7-9/10', '789']);
  assert.deepEqual(await part('bytes=4-99'), [206, 'bytes 4-9/10', '456789']);
  assert.deepEqual(await part('bytes=20-'), [416, 'bytes */10', '']);
});

await test('a missing clip is a 404', async () => {
  const none = appOn(fakeGitHub({ prs: [pr] }));
  assert.equal((await clip(none, `${folder}/9-after.webm`, null)).status, 404);
});
