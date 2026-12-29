import fs from 'node:fs';
import { withBrowser } from '../browser/launch.ts';

interface Picture {
  rows: number[];
  corner: number[];
}

interface Seen {
  width: number;
  height: number;
  seconds: number;
  first: Picture;
  last: Picture;
}

async function decode(data: string): Promise<Seen> {
  const decoder = new ImageDecoder({ data: Uint8Array.from(atob(data), (byte) => byte.charCodeAt(0)), type: 'image/webp' });
  await decoder.tracks.ready;
  const count = decoder.tracks.selectedTrack?.frameCount ?? 0;
  const canvas = document.createElement('canvas');
  const pictureOf = async (frameIndex: number): Promise<Picture> => {
    const { image } = await decoder.decode({ frameIndex });
    Object.assign(canvas, { width: image.displayWidth, height: image.displayHeight });
    const context = canvas.getContext('2d');
    context?.drawImage(image, 0, 0);
    image.close();
    const greens = (row: number): number[] => [...(context?.getImageData(0, row, canvas.width, 1).data ?? [])].filter((_, i) => i % 4 === 1);
    return {
      rows: Array.from({ length: canvas.height }, (_, row) => Math.min(...greens(row))),
      corner: [...(context?.getImageData(8, canvas.height - 100, 1, 1).data ?? [])].slice(0, 3),
    };
  };
  let time = 0;
  for (let frameIndex = 0; frameIndex < count; frameIndex++) {
    const { image } = await decoder.decode({ frameIndex });
    time += image.duration ?? 0;
    image.close();
  }
  return { first: await pictureOf(0), last: await pictureOf(count - 1), width: canvas.width, height: canvas.height, seconds: time / 1e6 };
}

export const watchClips = (files: string[]): Promise<Seen[]> => withBrowser(async (browser) => {
  const page = await browser.newPage();
  await page.goto('file:///');
  return Promise.all(files.map((file) => page.evaluate(decode, fs.readFileSync(file, 'base64'))));
});
