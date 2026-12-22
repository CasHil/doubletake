import { createHash } from 'node:crypto';
import { z } from 'zod';

const answer = z.object({
  verdict: z.enum(['pass', 'weak', 'fail', 'unchecked']),
  problem: z.string(),
  claims: z.array(z.object({ claim: z.string(), tried: z.string(), saw: z.string(), held: z.boolean() })),
  notes: z.string(),
});
export type Verdict = z.infer<typeof answer>;
export const answerSchema = z.toJSONSchema(answer, { target: 'draft-7' });

const remembered = answer.pick({ verdict: true, problem: true }).extend({ key: z.string() });
export type Earlier = z.infer<typeof remembered>;

const run = z.object({ is_error: z.boolean(), total_cost_usd: z.number().default(0), duration_ms: z.number().default(0), structured_output: z.unknown() });

const HEADINGS: Record<Verdict['verdict'], string> = {
  pass: '✅ Tried out: it does what it says',
  weak: '🔍 Tried out: it works, but the description doesn\'t show it',
  fail: '❌ Tried out: something is wrong',
  unchecked: '❔ Not tried out',
};
const MARK = '<!-- verify: ';

export const keyFor = (parts: string[]): string => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 16);

const unchecked = (problem: string): Verdict => ({ verdict: 'unchecked', problem, claims: [], notes: '' });

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function sound(verdict: Verdict): Verdict {
  if (verdict.verdict !== 'pass') return verdict;
  if (verdict.claims.length === 0) return { ...verdict, verdict: 'unchecked', problem: 'The agent passed it without trying anything.' };
  const broken = verdict.claims.find(({ held }) => !held);
  return broken ? { ...verdict, verdict: 'fail', problem: `This didn't hold: ${broken.claim}` } : verdict;
}

export function readRun(stdout: string): { verdict: Verdict; cost: number; seconds: number } {
  const result = run.safeParse(parsed(stdout)).data;
  if (!result) return { verdict: unchecked('The agent stopped before it had a verdict.'), cost: 0, seconds: 0 };
  const verdict = result.is_error ? undefined : answer.safeParse(result.structured_output).data;
  return {
    verdict: verdict ? sound(verdict) : unchecked('The agent ended without a verdict.'),
    cost: result.total_cost_usd,
    seconds: Math.round(result.duration_ms / 1000),
  };
}

const plain = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('@', '@\u200B').replaceAll(/\s+/g, ' ').trim();

export function commentFor({ verdict, problem, claims }: Verdict, key: string): string {
  const memory: Earlier = { verdict, problem, key };
  return [
    `### ${HEADINGS[verdict]}`,
    ...(problem ? [plain(problem)] : []),
    claims.map(({ claim, saw, held }) => `- ${held ? '✓' : '✗'} **${plain(claim)}** ${plain(saw)}`).join('\n'),
    `${MARK}${JSON.stringify(memory).replaceAll('<', String.raw`\u003c`).replaceAll('>', String.raw`\u003e`)} -->`,
  ].filter(Boolean).join('\n\n');
}

export const isVerdict = (body: string): boolean => body.includes(MARK);

export function earlierIn(body: string): Earlier | null {
  const memory = body.slice(body.lastIndexOf(MARK) + MARK.length, body.lastIndexOf(' -->'));
  return isVerdict(body) ? (remembered.safeParse(parsed(memory)).data ?? null) : null;
}

export const stands = (earlier: Earlier | null, key: string): boolean => earlier?.key === key && earlier.verdict !== 'unchecked';

export function logFor({ verdict, problem, claims, notes }: Verdict): string {
  const failed = claims.filter(({ held }) => !held).map(({ claim, tried, saw }) => `Failed claim: ${claim}\n  Tried: ${tried}\n  Saw: ${saw}`);
  return [...(notes ? [`Notes, not part of the verdict: ${notes}`] : []), ...failed, `Verdict: ${verdict}. ${problem}`].join('\n').replaceAll('::', ': :');
}
