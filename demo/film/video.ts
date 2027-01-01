import { execFileSync } from 'node:child_process';
import { cpSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeVideo } from '../../video/video.ts';
import { startAt } from './bill.ts';
import { ROOT } from './stamps.ts';

const PORT = 4890;
const STILL_AT = '5.5';

export async function filmVideo(folder: string): Promise<void> {
  const steps = /```md\n([\s\S]*?)```/.exec(readFileSync(join(ROOT, 'docs/pages/video.md'), 'utf8'))?.[1] ?? '';
  cpSync(join(ROOT, 'demo/app'), folder, { recursive: true });
  execFileSync('git', ['apply', join(ROOT, 'demo/changes/split/change.patch')], { cwd: folder });
  const { origin, stop } = await startAt(folder, PORT)();
  const video = join(ROOT, 'docs/images/demo.mp4');
  try {
    await makeVideo({ body: steps, app: origin, setup: null, titles: false, width: 800, out: video });
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-ss', STILL_AT, '-i', video, '-frames:v', '1', '-quality', '90', join(ROOT, 'docs/images/demo-still.webp')]);
  } finally {
    await stop();
  }
}
