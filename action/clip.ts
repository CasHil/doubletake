import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { CouldNotRun, messageOf } from './errors.ts';

const FPS = 12;
const MAX_WIDTH = 720;
const PALETTE = 'split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4';

export interface Footage {
  video: string;
  start: number;
  width: number;
}

export async function makeClip({ video, start, width }: Footage, file: string): Promise<void> {
  const filter = `fps=${FPS},scale=${Math.min(width, MAX_WIDTH)}:-1:flags=lanczos,${PALETTE}`;
  try {
    await promisify(execFile)('ffmpeg', ['-loglevel', 'error', '-y', '-ss', start.toFixed(2), '-i', video, '-vf', filter, file]);
  } catch (error) {
    console.error(messageOf(error));
    throw new CouldNotRun("Couldn't make the clip. The log says why.", { cause: error });
  }
}
