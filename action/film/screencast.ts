import fs from 'node:fs/promises';
import path from 'node:path';
import type { Page } from 'playwright';

export interface Shot {
  file: string;
  at: number;
}

export interface Film {
  shots: Shot[];
  stop: () => Promise<void>;
}

export const FPS = 25;
export const SHARPNESS = 2;
export const SHARP = [`--force-device-scale-factor=${SHARPNESS}`];
const QUALITY = 92;

export async function startFilm(page: Page, folder: string, { width, height }: { width: number; height: number }): Promise<Film> {
  const shots: Shot[] = [];
  const written: Promise<void>[] = [];
  await page.screencast.start({
    quality: QUALITY,
    size: { width: width * SHARPNESS, height: height * SHARPNESS },
    onFrame: ({ data, timestamp }) => {
      const file = path.join(folder, `shot-${shots.length}.jpg`);
      shots.push({ file, at: timestamp / 1000 });
      const writing = fs.writeFile(file, data);
      written.push(writing);
      return writing;
    },
  });
  return {
    shots,
    stop: async () => {
      await page.screencast.stop();
      await Promise.all(written);
    },
  };
}
