import type { Page } from 'playwright';
import { CouldNotRun } from '../errors.ts';
import { until } from '../browser/page.ts';
import { readAllLines, readVisibleLines } from '../sight/page-text.ts';

const PATIENCE = 15_000;
const LONGEST = 40;
const STARTS = /^(?:(?:still )?loading|please wait|laden|bezig met laden|even geduld|wird geladen|lädt|bitte warten|chargement|cargando|caricamento|carregando|読み込み中|加载中)(?!\p{L})/iu;
const ENDS_IN_DOTS = /(?:\.{2,}|…)$/u;

const isLoading = (line: string): boolean => /^loading$/i.test(line) || (line.length <= LONGEST && STARTS.test(line) && ENDS_IN_DOTS.test(line));

export const saysLoading = (lines: string[]): string | null => lines.find(isLoading) ?? null;

async function loadingLine(page: Page): Promise<string | null> {
  return saysLoading(await readAllLines(page)) && saysLoading(await readVisibleLines(page));
}

export async function untilLoaded(page: Page, scroll: () => Promise<void>): Promise<void> {
  let why = 'It could not be read';
  const look = async (): Promise<string | null> => {
    const before = await loadingLine(page);
    await scroll();
    return (await loadingLine(page)) ?? before;
  };
  const loaded = await until(async () => {
    const line = await look().catch(() => undefined);
    if (line) why = `It still said "${line}"`;
    return line === null ? true : null;
  }, PATIENCE);
  if (!loaded) throw new CouldNotRun(`${why} after ${PATIENCE / 1000} seconds, so it could not be compared.`);
}
