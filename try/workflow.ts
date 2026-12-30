import fs from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'yaml';
import { z } from 'zod';

const FOLDER = '.github/workflows';
const ACTION = /\/doubletake\/action@/i;
const FROM_GITHUB = '${{';

const values = z.record(z.string(), z.coerce.string()).nullish().transform((given) => given ?? {});
const step = z.object({ uses: z.string().optional(), with: values, env: values });
const job = z.object({ steps: z.array(step).default([]), env: values });
const workflow = z.object({ jobs: z.record(z.string(), job), env: values });

type Values = Record<string, string>;

export interface Workflow {
  file: string;
  inputs: Values;
  env: Values;
  onlyOnGitHub: string[];
}

const known = (all: Values): Values => Object.fromEntries(Object.entries(all).filter(([, value]) => !value.includes(FROM_GITHUB)));

function workflowIn(file: string, text: string): Workflow | null {
  const read = workflow.safeParse(parse(text));
  if (!read.success) return null;
  for (const { steps, env: ofJob } of Object.values(read.data.jobs)) {
    const found = steps.find(({ uses }) => uses !== undefined && ACTION.test(uses));
    if (found === undefined) continue;
    const env = { ...read.data.env, ...ofJob, ...found.env };
    return { file, inputs: known(found.with), env: known(env), onlyOnGitHub: Object.keys(env).filter((name) => env[name]?.includes(FROM_GITHUB)) };
  }
  return null;
}

export async function findWorkflow(root: string): Promise<Workflow | null> {
  const files = await fs.readdir(path.join(root, FOLDER)).catch(() => []);
  for (const name of files.filter((file) => /\.ya?ml$/.test(file)).toSorted()) {
    const file = path.posix.join(FOLDER, name);
    const text = await fs.readFile(path.join(root, file), 'utf8');
    if (!ACTION.test(text)) continue;
    const found = workflowIn(file, text);
    if (found !== null) return found;
  }
  return null;
}
