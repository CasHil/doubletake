import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { findWorkflow } from './workflow.ts';

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'doubletake-workflow-'));
process.on('exit', () => { fs.rmSync(temporary, { recursive: true, force: true }); });

const OTHER = `on: push
jobs:
  test:
    steps:
      - run: npm test
`;
const WORKFLOW = `on: pull_request
env: { TITLE: Bill, PEOPLE: 4 }
jobs:
  lint: { uses: ./.github/workflows/lint.yml }
  doubletake:
    env:
      TITLE: Lunch
      EMPTY:
      API_KEY: \${{ secrets.API_KEY }}
    steps:
      - uses: actions/setup-node@v7
        with: { node-version: 22 }
      - uses: CasHil/doubletake/action@v0.4.0
        with:
          build:
          start: node server.ts
          port: 4000
          pages: \${{ vars.PAGES }}
        env: { DEBUG: true }
`;

function repositoryWith(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(temporary, 'root-'));
  fs.mkdirSync(path.join(root, '.github/workflows'), { recursive: true });
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(root, '.github/workflows', name), text);
  return root;
}

await test('it reads the settings of the step with the action, and names what only GitHub knows', async () => {
  assert.deepEqual(await findWorkflow(repositoryWith({ 'a.yml': OTHER, 'b.yaml': WORKFLOW })), {
    file: '.github/workflows/b.yaml',
    inputs: { start: 'node server.ts', port: '4000' },
    env: { TITLE: 'Lunch', PEOPLE: '4', EMPTY: '', DEBUG: 'true' },
    onlyOnGitHub: { inputs: ['pages'], env: ['API_KEY'] },
  });
});

await test('without a workflow that uses the action there are no settings', async () => {
  assert.equal(await findWorkflow(repositoryWith({ 'a.yml': OTHER, 'notes.md': WORKFLOW })), null);
  assert.equal(await findWorkflow(temporary), null);
});
