import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// Vale only fails on errors, and it reads the "--" of a command in a code block as a dash.
const COMMAND_IN_CODE = / -- --\w/;
const EM_DASH = ':Tropes.EmDash:';

const vale = process.argv[2] ?? 'vale';
const { stdout, stderr, status, error } = spawnSync(vale, ['--output', 'line', 'README.md', 'AGENTS.md', 'docs/pages', 'skills'], { encoding: 'utf8' });
if (error || status === null || status > 1) {
  console.error(error?.message ?? (stderr || stdout));
  process.exit(2);
}

const lineOf = (finding: string): string => {
  const [file = '', line = '0'] = finding.split(':');
  return readFileSync(file, 'utf8').split('\n')[Number(line) - 1] ?? '';
};
const findings = stdout.split('\n').filter((finding) => finding && !(finding.includes(EM_DASH) && COMMAND_IN_CODE.test(lineOf(finding))));
if (findings.length > 0) {
  console.error(findings.join('\n'));
  process.exit(1);
}
