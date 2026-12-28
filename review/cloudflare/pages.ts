import { z } from 'zod';
import type { Cloudflare } from './api.ts';

const projectSchema = z.object({ subdomain: z.string() });
const domains = z.array(z.object({ name: z.string() }));
const zones = z.array(z.object({ id: z.string() }));
const records = z.array(z.object({ id: z.string().optional(), type: z.string(), content: z.string() }));

interface Site {
  project: string;
  hostname: string;
  subdomain: string;
}

interface Tools {
  api: Cloudflare;
  print: (line: string) => void;
}

const projectsOf = (api: Cloudflare): string => `/accounts/${api.account}/pages/projects`;

export async function ensureProject(api: Cloudflare, name: string): Promise<string> {
  const base = projectsOf(api);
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

const recordsOf = async (api: Cloudflare, zone: string, hostname: string): Promise<z.infer<typeof records>> =>
  records.parse((await api.read(`/zones/${zone}/dns_records?name=${hostname}`)) ?? []);

async function ensureRecord({ api, print }: Tools, { hostname, subdomain }: Site): Promise<void> {
  const zone = await zoneOf(api, hostname);
  if (!zone) {
    print(`To do by hand: add a CNAME record for ${hostname} that points to ${subdomain}. The token sees no Cloudflare zone for it.`);
    return;
  }
  const [record] = await recordsOf(api, zone, hostname);
  if (!record) await api.write({ method: 'POST', path: `/zones/${zone}/dns_records`, body: { type: 'CNAME', name: hostname, content: subdomain, proxied: true } });
  else if (record.content !== subdomain) print(`Left alone: ${hostname} already has a ${record.type} record. It should be a CNAME to ${subdomain}.`);
}

const domainsOf = async (api: Cloudflare, project: string): Promise<string[]> =>
  domains.parse((await api.read(`${projectsOf(api)}/${project}/domains`)) ?? []).map(({ name }) => name);

export async function freeHostname(api: Cloudflare, { project, hostname, subdomain }: Site): Promise<void> {
  if ((await domainsOf(api, project)).includes(hostname)) await api.write({ method: 'DELETE', path: `${projectsOf(api)}/${project}/domains/${hostname}`, body: null });
  const zone = await zoneOf(api, hostname);
  const [record] = zone ? await recordsOf(api, zone, hostname) : [];
  if (record?.id && record.content === subdomain) await api.write({ method: 'DELETE', path: `/zones/${zone}/dns_records/${record.id}`, body: null });
}

export async function ensureHostname(tools: Tools, site: Site): Promise<void> {
  const attached = await domainsOf(tools.api, site.project);
  if (!attached.includes(site.hostname)) await tools.api.write({ method: 'POST', path: `${projectsOf(tools.api)}/${site.project}/domains`, body: { name: site.hostname } });
  await ensureRecord(tools, site);
}
