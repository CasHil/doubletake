import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseVersions, versions, type Place, type Versions } from '../format/versions.ts';
import { appFrom, type StartApp } from './app/start.ts';
import { watchClips } from './fixture/clip.ts';
import { recordVersions } from './record-versions.ts';

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-versions-'));
process.on('exit', () => { fs.rmSync(out, { recursive: true, force: true }); });

const app = (branch: string, start = 'node server.ts'): StartApp =>
  appFrom({ directory: fileURLToPath(new URL(`fixture/${branch}`, import.meta.url)), build: null, start, port: 4394, ready: { path: '/', loginAllowed: false }, buildTimeout: 5000, startTimeout: 10_000 });

async function recordIn(section: string, sides: Partial<Record<'base' | 'pr', StartApp>> = {}): Promise<Versions> {
  const asked = parseVersions(`## Versions\n\n${section}`);
  assert.ok(asked);
  return recordVersions({ asked, sha: 'a'.repeat(40), baseSha: 'b'.repeat(40), preview: null, base: app('base'), pr: app('pr'), setup: null, out, ...sides });
}

const WHOLE_PHONE = 1298;
const placeOf = ({ place }: Versions['now']): Place => place ?? assert.fail('It has no place in the clip.');
const cornersOf = (films: Versions['now'][]): number[][] => films.map(placeOf).map(({ x, y }) => [x, y]);
const clipOf = ({ clip }: Versions): NonNullable<Versions['clip']> => clip ?? assert.fail('There is no clip.');

const COPY = '1. Copy\n   Given / (phone)\n   - click "Copy"\n   - see "Copied"\n';

await test('films every version next to how it is now, in one clip that says where each of them is', async () => {
  const recorded = await recordIn(`${COPY}
2. Prices
   Given /pricing (phone)
   - see "Prices"

3. Gone
   Given /pricing (phone)
   - see "Nothing like it"`);
  assert.deepEqual([recorded.now, ...recorded.versions].map(({ held }) => held), [false, true, true, false]);
  assert.deepEqual(recorded.versions.map(({ letter, title }) => `${letter} ${title}`), ['A Copy', 'B Prices', 'C Gone']);
  assert.deepEqual([recorded.versions[0]?.given, recorded.versions[0]?.steps], ['/ (phone)', ['click "Copy"', 'see "Copied"']]);
  const tall = placeOf(recorded.now).height;
  assert.ok(tall > 300 && tall < WHOLE_PHONE, `without the empty part below every version, it is ${tall} high`);
  assert.deepEqual(cornersOf([recorded.now, ...recorded.versions]), [[0, 88], [616, 88], [0, tall + 192], [616, tall + 192]]);
  assert.match(recorded.versions[2]?.error ?? '', /Nothing like it/);
  assert.deepEqual(versions.parse(JSON.parse(fs.readFileSync(path.join(out, 'versions.json'), 'utf8'))), recorded);
  const [clip] = await watchClips([path.join(out, 'versions.webp')]);
  const { width, height } = clipOf(recorded);
  assert.deepEqual([clip?.width, clip?.height], [width, height]);
  assert.deepEqual(fs.readdirSync(out).toSorted(), ['versions.json', 'versions.webp']);
});

await test('leaves out a side that cannot run, and says why', async () => {
  const recorded = await recordIn(`${COPY}\n2. Prices\n   Given /pricing (phone)\n   - dance "x"`, { base: app('base', 'exit 1') });
  const { now, versions: [first = assert.fail(), second = assert.fail()] } = recorded;
  assert.deepEqual([now.held, now.place, second.held, second.place], [null, null, null, null]);
  assert.match(String(now.error), /The base branch couldn't run/);
  assert.match(String(second.error), /Unknown step/);
  const { height } = placeOf(first);
  assert.deepEqual(first.place, { x: 0, y: 88, width: 600, height });
  assert.deepEqual(clipOf(recorded), { file: 'versions.webp', width: 600, height: 88 + height });
});

await test('says why there is nothing to see of now when the first version cannot be read', async () => {
  const { now, versions: [first, second] } = await recordIn(`1. Copy\n   Given / (phone)\n   - dance "x"\n\n2. Prices\n   Given /pricing (phone)\n   - see "Prices"`);
  assert.deepEqual([now.held, now.place, first?.held, second?.held], [null, null, null, true]);
  assert.match(String(now.error), /Unknown step/);
  assert.equal(now.error, first?.error);
});

await test('plays nothing while the versions cannot be read', async () => {
  const started: string[] = [];
  const noting = (branch: string): StartApp => () => {
    started.push(branch);
    return app(branch)();
  };
  const recorded = await recordIn(COPY, { base: noting('base'), pr: noting('pr') });
  assert.match(recorded.problems.join(), /has 1 numbered/);
  assert.equal(recorded.clip, null);
  assert.deepEqual(started, []);
});
