const QUOTED = { "'": "\\'", '\\"': '"' } as const;
const isQuoted = (found: string): found is keyof typeof QUOTED => found in QUOTED;

export const quote = (text: string): string =>
  `'${JSON.stringify(text).slice(1, -1).replace(/\\\\|\\"|'/g, (found) => (isQuoted(found) ? QUOTED[found] : found))}'`;

export const written = (text: string | RegExp): string => (typeof text === 'string' ? quote(text) : text.toString());
