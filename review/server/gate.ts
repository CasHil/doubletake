import { emailList, reviewer, type CertOf } from './access.ts';

const PUBLIC = '/icons/';
const READS = new Set(['GET', 'HEAD']);

export interface GateOptions {
  team: string;
  aud: string | undefined;
  emails: string | undefined;
  certOf: CertOf;
}

const refuse = (text: string, status: number): Response => new Response(text, { status });

export async function gate(request: Request, { team, aud, emails, certOf }: GateOptions): Promise<Response | null> {
  const url = new URL(request.url);
  const reads = READS.has(request.method);
  if (reads && url.pathname.startsWith(PUBLIC)) return null;
  const allowed = emailList(emails);
  if (!aud || allowed.length === 0) return refuse('Not set up yet.', 503);
  if (!reads && request.headers.get('origin') !== url.origin) return refuse('Cross-site request refused.', 403);
  const token = request.headers.get('cf-access-jwt-assertion');
  return (await reviewer(token, { team, aud, emails: allowed, certOf })) ? null : refuse('Only the reviewers of this app can open it.', 403);
}
