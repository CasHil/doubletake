import { copyFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { recordVersions } from '../../action/record-versions.ts';
import { parseVersions } from '../../format/versions.ts';
import { copyApp, startAt } from './bill.ts';
import { ROOT } from './stamps.ts';

const PORT = 4880;

export async function filmVersions(folder: string): Promise<void> {
  const asked = parseVersions(readFileSync(join(ROOT, 'demo/changes/versions/description.md'), 'utf8'));
  if (!asked) throw new Error('The description of "versions" has no versions.');
  const { base, pr } = copyApp(folder, { change: 'versions' });
  const out = join(folder, 'out');
  const { clip, versions } = await recordVersions({ asked, sha: '3f9c2ab', baseSha: '8d41c07', preview: null, base: startAt(base, PORT), pr: startAt(pr, PORT), setup: null, out });
  if (!clip || !versions.every(({ held }) => held)) throw new Error(`Every version should hold: ${JSON.stringify(versions)}`);
  for (const file of ['versions.webp', 'versions.json']) copyFileSync(join(out, file), join(ROOT, 'review/demo/clips', file));
}
