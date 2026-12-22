import { z } from 'zod';
import { emailList } from '../server/access.ts';
import { newVapidKeys, VAPID_PRIVATE, VAPID_PUBLIC } from '../server/push.ts';
import type { Settings } from '../settings.ts';
import type { Cloudflare } from './api.ts';
import { findStore, makeStore, remoteStore } from './kv.ts';

const LOGIN_LASTS = '720h';
const PENDING_AUD = 'NEW-ACCESS-AUDIENCE';

const projectSchema = z.object({ subdomain: z.string() });
const domains = z.array(z.object({ name: z.string() }));
const zones = z.array(z.object({ id: z.string() }));
const records = z.array(z.object({ type: z.string(), content: z.string() }));
const apps = z.array(z.object({ id: z.string(), domain: z.string().optional() }));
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

async function ensureProject({ api, settings }: Setup): Promise<string> {
  const name = settings.cloudflareProject;
  const base = `/accounts/${api.account}/pages/projects`;
  const project = (await api.read(`${base}/${name}`)) ?? (await api.write({ method: 'POST', path: base, body: { name, production_branch: 'main' } }));
  return projectSchema.safeParse(project).data?.subdomain ?? `${name}.pages.dev`;
}

async function zoneOf(api: Cloudflare, hostname: string): Promise<string | null> {
  const labels = hostname.split('.');
  for (let i = 0; i < labels.length - 1; i += 1) {
    const [zone] = zones.parse((await api.read(`/zones?name=${labels.slice(i).join('.')}`)) ?? []);
    if (zone) return zone.id;
  }
  return null;
}

async function ensureRecord({ api, print }: Setup, hostname: string, subdomain: string): Promise<void> {
  const zone = await zoneOf(api, hostname);
  if (!zone) {
    print(`To do by hand: add a CNAME record for ${hostname} that points to ${subdomain}. The token sees no Cloudflare zone for it.`);
    return;
  }
  const [record] = records.parse((await api.read(`/zones/${zone}/dns_records?name=${hostname}`)) ?? []);
  if (!record) await api.write({ method: 'POST', path: `/zones/${zone}/dns_records`, body: { type: 'CNAME', name: hostname, content: subdomain, proxied: true } });
  else if (record.content !== subdomain) print(`Left alone: ${hostname} already has a ${record.type} record. It should be a CNAME to ${subdomain}.`);
}

async function ensureHostname(setup: Setup, hostname: string, subdomain: string): Promise<void> {
  const { api, settings } = setup;
  const path = `/accounts/${api.account}/pages/projects/${settings.cloudflareProject}/domains`;
  const attached = domains.parse((await api.read(path)) ?? []);
  if (!attached.some(({ name }) => name === hostname)) await api.write({ method: 'POST', path, body: { name: hostname } });
  await ensureRecord(setup, hostname, subdomain);
}

async function saveApp({ api }: Setup, hosts: string[], app: Record<string, unknown> & { shown: object }): Promise<string> {
  const base = `/accounts/${api.account}/access/apps`;
  const existing = apps.parse((await api.read(`${base}?per_page=100`)) ?? []).find(({ domain }) => domain !== undefined && hosts.includes(domain));
  const { shown, ...body } = app;
  const saved = await api.write({ method: existing ? 'PUT' : 'POST', path: existing ? `${base}/${existing.id}` : base, body, shown });
  return savedApp.safeParse(saved).data?.aud ?? PENDING_AUD;
}

async function ensureAccess(setup: Setup, hosts: string[], subdomain: string): Promise<string> {
  const reviewers = emailList(setup.emails);
  const title = setup.settings.title;
  const login = {
    name: title, type: 'self_hosted', domain: hosts[0], self_hosted_domains: [...hosts, `*.${subdomain}`],
    session_duration: LOGIN_LASTS, app_launcher_visible: false,
  };
  const policy = { name: 'Reviewers', decision: 'allow' };
  const aud = await saveApp(setup, hosts, {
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
  return aud;
}

async function ensureStore({ api, settings }: Setup): Promise<string> {
  const id = (await findStore(api, settings.cloudflareProject)) ?? (await makeStore(api, settings.cloudflareProject));
  const store = remoteStore(api, id);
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
  const subdomain = await ensureProject(setup);
  if (settings.hostname) await ensureHostname(setup, settings.hostname, subdomain);
  const hosts = settings.hostname ? [settings.hostname, subdomain] : [subdomain];
  const aud = await ensureAccess(setup, hosts, subdomain);
  return { aud, storeId: await ensureStore(setup), host: hosts[0] ?? subdomain };
}
