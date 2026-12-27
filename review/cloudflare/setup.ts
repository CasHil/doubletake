import { z } from 'zod';
import { emailList } from '../server/access.ts';
import { newVapidKeys, SUBSCRIPTION, type ListingStore, VAPID_PRIVATE, VAPID_PUBLIC } from '../server/push.ts';
import type { Settings } from '../settings.ts';
import type { Cloudflare } from './api.ts';
import { findStore, makeStore, remoteStore } from './kv.ts';
import { ensureHostname, ensureProject } from './pages.ts';

const LOGIN_LASTS = '720h';
const PENDING_AUD = 'NEW-ACCESS-AUDIENCE';

const apps = z.array(z.object({ id: z.string(), domain: z.string().optional(), self_hosted_domains: z.array(z.string()).default([]) }));
const savedApp = z.object({ aud: z.string() });

export interface Setup {
  api: Cloudflare;
  settings: Settings;
  emails: string | undefined;
  print: (line: string) => void;
}

export interface Deployed {
  aud: string;
  storeId: string;
  host: string;
}

interface Saved {
  aud: string;
  leftHost: boolean;
}

async function saveApp({ api }: Setup, hosts: string[], app: Record<string, unknown> & { self_hosted_domains: string[]; shown: object }): Promise<Saved> {
  const base = `/accounts/${api.account}/access/apps`;
  const existing = apps.parse((await api.read(`${base}?per_page=100`)) ?? []).find((one) => [one.domain ?? '', ...one.self_hosted_domains].some((host) => hosts.includes(host)));
  const { shown, ...body } = app;
  const saved = await api.write({ method: existing ? 'PUT' : 'POST', path: existing ? `${base}/${existing.id}` : base, body, shown });
  const leftHost = existing?.self_hosted_domains.some((host) => !app.self_hosted_domains.includes(host)) ?? false;
  return { aud: savedApp.safeParse(saved).data?.aud ?? PENDING_AUD, leftHost };
}

async function ensureAccess(setup: Setup, hosts: string[], subdomain: string): Promise<Saved> {
  const reviewers = emailList(setup.emails);
  const title = setup.settings.title;
  const login = {
    name: title, type: 'self_hosted', domain: hosts[0], self_hosted_domains: [...hosts, `*.${subdomain}`],
    session_duration: LOGIN_LASTS, app_launcher_visible: false,
  };
  const policy = { name: 'Reviewers', decision: 'allow' };
  const saved = await saveApp(setup, hosts, {
    ...login,
    policies: [{ ...policy, include: reviewers.map((email) => ({ email: { email } })) }],
    shown: { ...login, policies: [{ ...policy, include: `<${reviewers.length} addresses from REVIEWER_EMAILS>` }] },
  });
  const paths = hosts.map((host) => `${host}/icons`);
  const icons = {
    name: `${title} icons`, type: 'self_hosted', domain: paths[0], self_hosted_domains: paths, app_launcher_visible: false,
    policies: [{ name: 'Anyone', decision: 'bypass', include: [{ everyone: {} }] }],
  };
  await saveApp(setup, paths, { ...icons, shown: icons });
  return saved;
}

async function forgetPhones(store: ListingStore): Promise<void> {
  for (const { key } of await store.list(SUBSCRIPTION)) await store.delete(key);
}

async function ensureStore({ api, settings }: Setup, leftHost: boolean): Promise<string> {
  const id = (await findStore(api, settings.cloudflareProject)) ?? (await makeStore(api, settings.cloudflareProject));
  const store = remoteStore(api, id);
  if (leftHost) await forgetPhones(store);
  if (!(await store.get(VAPID_PUBLIC))) {
    const keys = await newVapidKeys();
    await store.put(VAPID_PRIVATE, JSON.stringify(keys.privateJwk));
    await store.put(VAPID_PUBLIC, keys.publicKey);
  }
  return id;
}

export async function setUp(setup: Setup): Promise<Deployed> {
  const { settings, emails } = setup;
  if (emailList(emails).length === 0) throw new Error('Set REVIEWER_EMAILS to the addresses that may log in, separated by commas.');
  const subdomain = await ensureProject(setup.api, settings.cloudflareProject);
  if (settings.hostname) await ensureHostname(setup, { project: settings.cloudflareProject, hostname: settings.hostname, subdomain });
  const hosts = settings.hostname ? [settings.hostname, subdomain] : [subdomain];
  const { aud, leftHost } = await ensureAccess(setup, hosts, subdomain);
  return { aud, storeId: await ensureStore(setup, leftHost), host: hosts[0] ?? subdomain };
}
