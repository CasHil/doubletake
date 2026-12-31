import { hash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

export const BYTES = 3;
const MOST_BYTES = 1024 ** 3;

export interface Picture {
  width: number;
  height: number;
  pixels: Buffer;
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

async function ffmpeg(input: Buffer, options: string[]): Promise<Buffer> {
  const running = promisify(execFile)('ffmpeg', ['-loglevel', 'error', ...options, 'pipe:1'], { encoding: 'buffer', maxBuffer: MOST_BYTES });
  running.child.stdin?.on('error', () => undefined).end(input);
  return (await running).stdout;
}

export async function readPicture(png: Buffer): Promise<Picture> {
  const pixels = await ffmpeg(png, ['-f', 'png_pipe', '-i', 'pipe:0', '-f', 'rawvideo', '-pix_fmt', 'rgb24']);
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20), pixels };
}

export const toPng = ({ width, height, pixels }: Picture): Promise<Buffer> =>
  ffmpeg(pixels, ['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${width}x${height}`, '-i', 'pipe:0', '-f', 'image2pipe', '-c:v', 'png']);

export function rowAt({ width, pixels }: Picture, y: number): Buffer {
  return pixels.subarray(y * width * BYTES, (y + 1) * width * BYTES);
}

export const rowsOf = (picture: Picture): string[] => Array.from({ length: picture.height }, (_, y) => hash('sha1', rowAt(picture, y), 'base64'));

export function columnsWhere(row: Buffer, other: (at: number) => number | undefined): [first: number, last: number] | null {
  const first = row.findIndex((value, at) => value !== other(at));
  if (first === -1) return null;
  const last = row.findLastIndex((value, at) => value !== other(at));
  return [Math.floor(first / BYTES), Math.floor(last / BYTES)];
}

export const backgroundOf = (row: Buffer) => (at: number): number | undefined => row[at % BYTES];

export function rowDifference(row: Buffer, other: (at: number) => number | undefined, [left, right]: [number, number]): number {
  let sum = 0;
  for (let at = left * BYTES; at < right * BYTES; at += 1) sum += Math.abs((row[at] ?? 0) - (other(at) ?? 0));
  return sum;
}

export const isInk = (row: Buffer, x: number): boolean => row.compare(row, 0, BYTES, x * BYTES, (x + 1) * BYTES) !== 0;

export function crop(picture: Picture, { left, top, right, bottom }: Box): Picture {
  const rows = Array.from({ length: bottom - top }, (_, i) => rowAt(picture, top + i).subarray(left * BYTES, right * BYTES));
  return { width: right - left, height: bottom - top, pixels: Buffer.concat(rows) };
}

function walkEdges({ left, top, right, bottom }: Box, visit: (x: number, y: number) => void): void {
  for (let x = left; x < right; x += 1) for (const y of [top, bottom - 1]) visit(x, y);
  for (let y = top; y < bottom; y += 1) for (const x of [left, right - 1]) visit(x, y);
}

export function outline(picture: Picture, { left, top, right, bottom }: Box, colour: number[]): void {
  const { width, height, pixels } = picture;
  const paint = (x: number, y: number): void => {
    if (x >= 0 && y >= 0 && x < width && y < height) pixels.set(colour, (y * width + x) * BYTES);
  };
  for (const inset of [0, 1]) walkEdges({ left: left + inset, top: top + inset, right: right - inset, bottom: bottom - inset }, paint);
}

export const touch = (a: Box, b: Box): boolean => a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;

const joined = (boxes: Box[]): Box => ({
  left: Math.min(...boxes.map(({ left }) => left)),
  top: Math.min(...boxes.map(({ top }) => top)),
  right: Math.max(...boxes.map(({ right }) => right)),
  bottom: Math.max(...boxes.map(({ bottom }) => bottom)),
});

export function joinTouching(boxes: Box[]): Box[] {
  let found: Box[] = [];
  for (const box of boxes) {
    let whole = box;
    for (let near = found.filter((one) => touch(one, whole)); near.length > 0; near = found.filter((one) => touch(one, whole))) {
      found = found.filter((one) => !near.includes(one));
      whole = joined([whole, ...near]);
    }
    found.push(whole);
  }
  return found;
}
