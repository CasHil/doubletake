import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const MAIN = fileURLToPath(new URL('../keep/main.ts', import.meta.url));
const SERVER = fileURLToPath(new URL('../demo/app/server.ts', import.meta.url));
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-video-test-'));
const app = spawn(process.execPath, [SERVER], { env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'ignore'] });
const address = String((await once(app.stdout, 'data'))[0]).trim();
app.stdout.destroy();
app.unref();
process.on('exit', () => {
  app.kill();
  fs.rmSync(temporary, { recursive: true, force: true });
});

const part = (n: number, given: string, text: string): string => `${n}. **The bill, part ${n}**\n   Given ${given}\n   - Then see "${text}"\n`;

function make(body: string, ...args: string[]): { status: number | null; stdout: string; stderr: string; out: string } {
  const folder = fs.mkdtempSync(path.join(temporary, 'made-'));
  const [file, out] = [path.join(folder, 'demo.md'), path.join(folder, 'new', 'demo.mp4')];
  fs.writeFileSync(file, body);
  return { ...spawnSync(process.execPath, [MAIN, 'video', '--body', file, '--app', address, '--out', out, ...args], { encoding: 'utf8', timeout: 120_000 }), out };
}

function shapeOf(file: string): { codec: string; pixels: string; width: number; height: number; long: number } {
  const { stderr } = spawnSync('ffmpeg', ['-hide_banner', '-i', file], { encoding: 'utf8' });
  const [, minutes, seconds] = /Duration: 00:(\d+):([\d.]+)/.exec(stderr) ?? [];
  const [, codec = '', pixels = '', width, height] = /Video: (\w+).*?, (yuv\w+)\(.*?\), (\d+)x(\d+)/.exec(stderr) ?? [];
  return { codec, pixels, width: Number(width), height: Number(height), long: 60 * Number(minutes) + Number(seconds) };
}

await test('it makes one widescreen video of all parts, as wide as a slide', () => {
  const { stdout, stderr, status, out } = make(`## Criteria\n\n${part(1, '/', '€80')}${part(2, '/ (phone)', '€80')}`);
  assert.equal(stderr, '');
  assert.equal(status, 0);
  const seconds = Number(/, (\d+) seconds\.\n$/.exec(stdout)?.[1]);
  const { width, height, codec, pixels, long } = shapeOf(out);
  assert.deepEqual({ width, height, codec, pixels }, { width: 1920, height: 1080, codec: 'h264', pixels: 'yuv420p' });
  assert.ok(Math.abs(long - seconds) <= 1);
});

await test('a step that cannot be done stops it, and leaves no video', () => {
  const { status, stderr, out } = make(`## Criteria\n\n${part(1, '/', 'Nowhere')}`);
  assert.match(stderr, /^"The bill, part 1" stopped: Expected to see "Nowhere", .*\nNo video was made\.\n$/);
  assert.equal(status, 1);
  assert.equal(fs.existsSync(out), false);
});

await test('it says what is wrong before it films anything', () => {
  assert.match(make('## Criteria\n\n1. **Bill**\n   Given /\n   - Then the total is there\n').stderr, /^"Bill": /);
  assert.match(make('## Criteria\n\nNone: only tests').stderr, /nothing to film/);
  assert.match(make('No steps').stderr, /No "## Criteria" section/);
  assert.match(make(part(1, '/', '€80'), '--out', 'demo.gif').stderr, /ends in \.mp4/);
  assert.match(make(part(1, '/', '€80'), '--width', 'wide').stderr, /^--width needs a number/);
  assert.match(spawnSync(process.execPath, [MAIN, 'video', '--app', address], { encoding: 'utf8' }).stderr, /^--body is missing\./);
});
