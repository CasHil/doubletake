import crypto from 'node:crypto';
import { parseCriteria } from '../format/criteria.ts';
import { serve } from './fixture/app.ts';
import { crop, readPicture, rowAt, toPng } from './picture.ts';
import { compareEnds } from './ends.ts';
import { recordTake } from './take.ts';
const s = await serve(false);
const origin = `http://127.0.0.1:${(s.address() as { port: number }).port}`;
const { criteria } = parseCriteria('## Criteria\n1. x\n   Given / (kept)\n   - Then see "Share this page"');
let first: Buffer | undefined;
const one = async (i: number) => {
  let end: any;
  await recordTake(criteria[0]!, { origin, storageState: null, clip: `/tmp/${i}.webp`, atEnd: (e) => { end = e; } });
  if (!('picture' in (end ?? {}))) return console.log(i, end);
  first ??= end.picture;
  const [a, b] = await Promise.all([readPicture(first!), readPicture(end.picture)]);
  let [top, bottom, left, right, most, count] = [1e9, 0, 1e9, 0, 0, 0];
  for (let y = 0; y < a.height; y += 1) { const [r, q] = [rowAt(a, y), rowAt(b, y)]; for (let x = 0; x < r.length; x += 1) { const d = Math.abs(r[x]! - q[x]!); if (d) { count += 1; most = Math.max(most, d); top = Math.min(top, y); bottom = Math.max(bottom, y); left = Math.min(left, x / 3 | 0); right = Math.max(right, x / 3 | 0); } } }
  if (count) for (const one of [a, b]) console.log('PNG', (await toPng(crop(one, { left: 30, top: 240, right: 130, bottom: 300 }))).toString('base64'));
  console.log(i, crypto.createHash('md5').update(b.pixels).digest('hex').slice(0, 6), (await compareEnds(i + 1, { before: { picture: first! }, after: end }, '/tmp'))?.look, count ? { top, bottom, left, right, most, count } : 'same');
};
for (let i = 0; i < 16; i += 2) await Promise.all([one(i), one(i + 1)]);
process.exit(0);
