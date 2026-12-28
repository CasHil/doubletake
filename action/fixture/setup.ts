import type { SetupInput } from '../app/setup.ts';

export default async function setup({ page, context, origin, options }: SetupInput): Promise<void> {
  await page.goto(origin);
  await page.evaluate((theme) => { localStorage.setItem('theme', theme); }, options.dark ? 'dark' : 'light');
  await context.addCookies([{ name: 'session', value: process.env['FIXTURE_SESSION'] ?? '', url: origin }]);
}
