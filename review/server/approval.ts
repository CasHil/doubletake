import type { ChangedFile, Changes } from './facts.ts';

const HUNK_POSITION = /^@@ .*$/gm;

export interface Version {
  sha: string;
  change: string | null;
}

function contentOf({ filename, status, previous_filename: before, patch, sha }: ChangedFile): string | null {
  const content = patch?.replace(HUNK_POSITION, '@@') ?? sha;
  return content === undefined ? null : JSON.stringify([filename, status, before ?? null, content]);
}

export async function changeOf({ files }: Changes, total: number): Promise<string | null> {
  const contents = (files ?? []).map(contentOf);
  if (contents.length === 0 || contents.length < total || contents.includes(null)) return null;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(contents.join('\n')));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export const approvalOf = ({ sha, change }: Version): string => (change ? `${sha} ${change}` : sha);

export function covers(approval: string | null, { sha, change }: Version): boolean {
  const [approvedSha, approvedChange] = approval?.split(' ') ?? [];
  return approvedSha === sha || (change !== null && approvedChange === change);
}
