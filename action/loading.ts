import type { Page } from 'playwright';
import { CouldNotRun } from './errors.ts';
import { until } from './page.ts';
import { readAllWords, takeWords } from './words.ts';

const PATIENCE = 15_000;
const LOADING = /^(?:(?:still )?loading|please wait|laden|bezig met laden|even geduld|wird geladen|lädt|bitte warten|chargement|cargando|caricamento|carregando|読み込み中|加载中)(?: [^.…]{1,30})?(?:\.{2,3}|…)$|^loading$/iu;

export const saysLoading = (lines: string[]): string | null => lines.find((line) => LOADING.test(line)) ?? null;

async function loadingLine(page: Page): Promise<string | null> {
  return saysLoading(await readAllWords(page)) && saysLoading(await takeWords(page));
}

export async function untilLoaded(page: Page, scroll: () => Promise<void>): Promise<void> {
  let why = 'It could not be read';
  const look = async (): Promise<string | null> => {
    const before = await loadingLine(page);
    await scroll();
    return (await loadingLine(page)) ?? before;
  };
  const loaded = await until(async () => {
    const said = await look().catch(() => undefined);
    if (said) why = `It still said "${said}"`;
    return said === null ? true : null;
  }, PATIENCE);
  if (!loaded) throw new CouldNotRun(`${why} after ${PATIENCE / 1000} seconds, so it could not be compared.`);
}
