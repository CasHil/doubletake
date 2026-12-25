import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

export interface Branch {
  owner: string;
  name: string;
  upstream: string | null;
}

const git = async (...args: string[]): Promise<string | null> => {
  const answer = await run('git', args).then(({ stdout }) => stdout.trim(), () => null);
  return answer === '' ? null : answer;
};

export const ownerIn = (address: string): string | null => /([^/:]+)\/[^/:]+?\/?$/.exec(address)?.[1] ?? null;

async function pushedTo(name: string): Promise<string> {
  const remote = await git('config', `branch.${name}.pushRemote`) ?? await git('config', 'remote.pushDefault') ?? await git('config', `branch.${name}.remote`) ?? 'origin';
  return await git('remote', 'get-url', '--push', remote) ?? remote;
}

export async function currentBranch(): Promise<Branch> {
  const name = await git('branch', '--show-current');
  if (name === null) throw new Error('You are not on a branch. Pass the number of the pull request: --pr 12.');
  const owner = ownerIn(await pushedTo(name));
  if (owner === null) throw new Error(`Couldn't tell where the branch ${name} was pushed to. Pass the number of the pull request: --pr 12.`);
  const upstream = (await git('config', `branch.${name}.merge`))?.replace('refs/heads/', '') ?? null;
  return { owner, name, upstream: upstream === name ? null : upstream };
}
