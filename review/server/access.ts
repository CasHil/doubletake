import { z } from 'zod';

const ALGORITHM = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
const CERTS_FRESH_MS = 10 * 60 * 1000;

const header = z.object({ kid: z.string() });
const claimsSchema = z.object({
  exp: z.number(),
  iss: z.string(),
  aud: z.union([z.string(), z.array(z.string())]),
  email: z.string(),
});
type Claims = z.infer<typeof claimsSchema>;

const certsSchema = z.object({ keys: z.array(z.object({ kid: z.string(), kty: z.string(), n: z.string(), e: z.string() })) });
type Cert = z.infer<typeof certsSchema>['keys'][number];

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;
export type CertOf = (kid: string) => Promise<Cert | undefined>;

export const issuer = (team: string): string => `https://${team}.cloudflareaccess.com`;

export function certSource(team: string, fetcher: Fetcher, clock: () => number = Date.now): CertOf {
  let known: Cert[] = [];
  let readAt = -Infinity;
  const read = async (): Promise<void> => {
    const response = await fetcher(`${issuer(team)}/cdn-cgi/access/certs`);
    known = certsSchema.parse(await response.json()).keys;
    readAt = clock();
  };
  return async (kid) => {
    const fresh = clock() - readAt < CERTS_FRESH_MS;
    if (!fresh || !known.some((cert) => cert.kid === kid)) await read();
    return known.find((cert) => cert.kid === kid);
  };
}

function bytes(part: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(part.replaceAll('-', '+').replaceAll('_', '/')), (ch) => ch.charCodeAt(0));
}

const decode = (part: string): unknown => JSON.parse(new TextDecoder().decode(bytes(part)));

async function signed(token: string, certOf: CertOf): Promise<Claims | null> {
  const [head, body, signature, ...rest] = token.split('.');
  if (!head || !body || !signature || rest.length > 0) return null;
  const cert = await certOf(header.parse(decode(head)).kid);
  if (!cert) return null;
  const key = await crypto.subtle.importKey('jwk', { kty: cert.kty, n: cert.n, e: cert.e }, ALGORITHM, false, ['verify']);
  const valid = await crypto.subtle.verify(ALGORITHM, key, bytes(signature), new TextEncoder().encode(`${head}.${body}`));
  return valid ? claimsSchema.parse(decode(body)) : null;
}

export function emailList(value: string | undefined): string[] {
  return (value ?? '').split(',').map((email) => email.trim().toLowerCase()).filter(Boolean);
}

interface Login {
  team: string;
  aud: string;
  emails: string[];
  certOf: CertOf;
  now?: number;
}

function trusted(claims: Claims, { team, aud, emails, now = Date.now() }: Login): boolean {
  const fresh = claims.exp * 1000 > now;
  const ours = claims.iss === issuer(team) && [claims.aud].flat().includes(aud);
  return fresh && ours && emails.includes(claims.email.toLowerCase());
}

export async function reviewer(token: string | null, login: Login): Promise<string | null> {
  if (!token || !login.aud || login.emails.length === 0) return null;
  const claims = await signed(token, login.certOf).catch(() => null);
  return claims && trusted(claims, login) ? claims.email : null;
}
