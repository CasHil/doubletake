import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { configFor, descriptionOf, lookAt } from './project.ts';

await test('the folder and the address come from the Playwright config', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-project-'));
  process.on('exit', () => { fs.rmSync(root, { recursive: true, force: true }); });
  assert.deepEqual(await lookAt(root), { config: null, tests: 'tests', hasBaseURL: false, installed: false });
  fs.writeFileSync(path.join(root, 'package.json'), '{ "devDependencies": { "@playwright/test": "^1.63.0" } }');
  fs.writeFileSync(path.join(root, 'playwright.config.ts'), "export default { testDir: './e2e', use: {\n  // baseURL: 'http://localhost:3000',\n} };");
  assert.deepEqual(await lookAt(root), { config: 'playwright.config.ts', tests: 'e2e', hasBaseURL: false, installed: true });
});

await test('a project without a config gets one that is found again', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-project-'));
  process.on('exit', () => { fs.rmSync(root, { recursive: true, force: true }); });
  fs.writeFileSync(path.join(root, 'playwright.config.ts'), configFor('http://localhost:3000', 'e2e/kept'));
  assert.deepEqual(await lookAt(root), { config: 'playwright.config.ts', tests: 'e2e/kept', hasBaseURL: true, installed: false });
});

await test('without the GitHub CLI it says how to go on', async (t) => {
  const { PATH } = process.env;
  t.after(() => { process.env['PATH'] = PATH; });
  process.env['PATH'] = '';
  await assert.rejects(descriptionOf('12'), /--body description\.md/);
});
