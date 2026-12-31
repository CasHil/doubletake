import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { recordVersions } from '../../action/record-versions.ts';
import { parseVersions } from '../../format/versions.ts';
import { copyApp, startAt } from './bill.ts';
import { ROOT } from './stamps.ts';

const PORT = 4880;
const CLIPS = join(ROOT, 'review/demo/clips');

export async function filmVersions(folder: string): Promise<void> {
  const asked = parseVersions(readFileSync(join(ROOT, 'demo/changes/versions/description.md'), 'utf8'));
  if (!asked) throw new Error('The description of "versions" has no versions.');
  const { base, pr } = copyApp(folder, { change: 'versions' });
  const out = join(folder, 'out');
  const recorded = await recordVersions({ asked, sha: '3f9c2ab', baseSha: '8d41c07', preview: null, base: startAt(base, PORT), pr: startAt(pr, PORT), setup: null, out });
  if (!recorded.clip || !recorded.versions.every(({ held }) => held)) throw new Error(`Every version should hold: ${JSON.stringify(recorded.versions)}`);
  copyFileSync(join(out, 'versions.webp'), join(CLIPS, 'versions.webp'));
  writeFileSync(join(CLIPS, 'versions.json'), `${JSON.stringify(recorded)}\n`);
}
