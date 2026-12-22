import { messageOf } from './errors.ts';

const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

const escaped = (text: string): string => text.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');

export const annotate = (level: 'error' | 'notice', message: string): void => {
  console.log(`::${level} title=Doubletake::${escaped(message)}`);
};

export async function runCommand(command: () => Promise<void> | void): Promise<void> {
  for (const name of SIGNALS) process.on(name, () => process.exit(1));
  try {
    await command();
  } catch (error) {
    annotate('error', messageOf(error));
    process.exitCode = 1;
  }
}
