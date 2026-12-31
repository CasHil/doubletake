import assert from 'node:assert/strict';
import test from 'node:test';
import { FORMAT_VERSION, results, type Results } from '../format/results.ts';
import { versions } from '../format/versions.ts';
import { exitCodeOf, reportOf, versionsExitCode, versionsReport } from './report.ts';

const page = { path: '/', options: {}, look: 'different', reason: null, before: 'a.png', after: 'b.png' };
const held = { clip: null, held: true, error: null };
const criterion = { n: 1, title: 'Tea\u001B[2J', path: '/tea', options: {}, steps: [], before: { ...held, held: false }, after: held, both: { sideBySide: '1.webp', stacked: '1s.webp' }, end: null, verdict: 'pass', reason: null };
const recorded = (changed: object): Results => results.parse({ version: FORMAT_VERSION, sha: 'a', baseSha: 'b', preview: null, problems: [], none: null, criteria: [criterion], pages: [], ...changed });

await test('a pass names the clip, and says so when something else changed too', () => {
  assert.equal(reportOf(recorded({}), '/out'), '1 of 1 criteria pass.\n\n✓ 1. Tea[2J: pass\n   Clip: /out/1.webp');
  assert.match(reportOf(recorded({ pages: [page] }), '/out'), /^1 of 1 criteria pass, but more looks different\.[\s\S]*! \/ looks different\.\n {3}Before: \/out\/a\.png\n {3}After: \/out\/b\.png$/);
});

await test('a page that looks different is named with its options', () => {
  const pages = [{ ...page, options: { phone: true, dark: true } }, { ...page, look: 'unchecked', reason: 'It kept moving.', options: { phone: true } }];
  assert.match(reportOf(recorded({ pages }), '/out'), /! \/ \(phone, dark\) looks different\.[\s\S]*\? \/ \(phone\) couldn't be compared/);
});

await test('what could not be compared is named with its reason, and is no pass', () => {
  const ofPage = recorded({ pages: [{ ...page, look: 'unchecked', reason: 'It kept moving.' }] });
  assert.match(reportOf(ofPage, '/out'), /^1 of 1 criteria pass\. Not everything could be compared\.\n[\s\S]*\? \/ couldn't be compared: It kept moving\.$/);
  const ofEnd = recorded({ criteria: [{ ...criterion, end: { look: 'unchecked', reason: 'It kept moving.', before: null, after: null } }] });
  assert.match(reportOf(ofEnd, '/out'), /^1 of 1 criteria pass\. Not everything could be compared\.\n[\s\S]*It kept moving\.$/);
  assert.deepEqual([ofPage, ofEnd, recorded({}), recorded({ pages: [page] })].map(exitCodeOf), [2, 2, 0, 0]);
});

await test('a description that says nothing changes is only right when every page looks the same', () => {
  const none = { none: 'only tests', criteria: [] };
  assert.equal(reportOf(recorded({ ...none, pages: [{ ...page, look: 'same' }] }), '/out'), 'Nothing a visitor sees changes.');
  assert.equal(exitCodeOf(recorded({ ...none, pages: [page] })), 1);
  assert.match(reportOf(recorded({ ...none, pages: [page] }), '/out'), /^The description says that nothing visible changes, but a page looks different\./);
  assert.equal(exitCodeOf(recorded({ ...none, pages: [{ ...page, look: 'unchecked' }] })), 2);
  assert.match(reportOf(recorded({ ...none, pages: [{ ...page, look: 'unchecked' }] }), '/out'), /^Not every page could be compared/);
});

await test('versions to pick from name one clip, and what went wrong in any of them', () => {
  const version = { letter: 'A', title: 'Type it', given: '/', steps: [], held: true, error: null, place: null };
  const broken = { ...version, letter: 'B', title: 'Count up', held: false, error: 'Nothing on the page says "€20".' };
  const filmed = versions.parse({ version: 1, sha: 'a', baseSha: 'b', preview: null, problems: [], phone: true, clip: { file: 'versions.webp', width: 2, height: 2 }, now: { held: false, error: null, place: null }, versions: [version, broken] });
  assert.equal(versionsReport(filmed, '/out'), '2 versions to pick from.\n\nClip: /out/versions.webp\n\n✓ A. Type it\n✗ B. Count up: Nothing on the page says "€20".');
  assert.match(versionsReport({ ...filmed, clip: null, problems: ['No room.'] }, '/out'), /There is no clip of them\.\nNo room\./);
  const [first = assert.fail('no version')] = filmed.versions;
  const ofAll = (second: boolean | null, clip = filmed.clip): number => versionsExitCode({ ...filmed, clip, versions: [first, { ...first, held: second }] });
  assert.deepEqual([ofAll(true), ofAll(false), ofAll(null), ofAll(true, null)], [0, 1, 2, 2]);
  const withoutNow = { ...filmed, now: { held: null, error: 'The app did not start.', place: null }, versions: [first, first] };
  assert.equal(versionsExitCode(withoutNow), 2);
  assert.match(versionsReport(withoutNow, '/out'), /\n\n\? Now: The app did not start\.\n✓ A\. Type it/);
});
