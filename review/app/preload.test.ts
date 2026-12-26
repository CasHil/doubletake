import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isAnimated, isVideo, lengthOf, playedOnce } from './preload.ts';

const chunk = (name: string, body: Buffer): Buffer => {
  const size = Buffer.alloc(4);
  size.writeUInt32LE(body.length);
  return Buffer.concat([Buffer.from(name), size, body, Buffer.alloc(body.length % 2)]);
};

function frame(ms: number, bytes: number): Buffer {
  const body = Buffer.alloc(16 + bytes);
  body.writeUIntLE(ms, 12, 3);
  return chunk('ANMF', body);
}

const loops = (file: ArrayBuffer): number => Buffer.from(file).readUInt16LE(Buffer.from(file).indexOf('ANIM') + 12);
const webp = (...chunks: Buffer[]): ArrayBuffer => new Uint8Array(chunk('RIFF', Buffer.concat([Buffer.from('WEBP'), ...chunks]))).buffer;

await test('reads how long an animated WebP takes', () => {
  assert.equal(lengthOf(webp(chunk('VP8X', Buffer.alloc(10)), chunk('ANIM', Buffer.alloc(6)), frame(40, 3), frame(1200, 8))), 1240);
  assert.equal(lengthOf(webp(chunk('VP8 ', Buffer.alloc(30)))), 0);
});

await test('an animated WebP plays once, and the loaded one stays as it was', () => {
  const forever = webp(chunk('VP8X', Buffer.alloc(10)), chunk('ANIM', Buffer.alloc(6)), frame(40, 3));
  assert.equal(loops(playedOnce(forever)), 1);
  assert.equal(loops(forever), 0);
  assert.equal(playedOnce(forever).byteLength, forever.byteLength);
});

await test('a clip is told apart from a picture, also with the version of its recording behind it', () => {
  for (const clip of ['/clips/1-after.webm', '/clips/1-after.mp4?0123abcd']) assert.deepEqual([isVideo(clip), isAnimated(clip)], [true, false]);
  for (const clip of ['/clips/1-after.webp', '/clips/1-after.webp?0123abcd']) assert.deepEqual([isVideo(clip), isAnimated(clip)], [false, true]);
});
