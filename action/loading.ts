import type { Page } from 'playwright';
import { CouldNotRun } from './errors.ts';
import { until } from './page.ts';
import { readAllWords, takeWords } from './words.ts';

const PATIENCE = 15_000;
const LOADING = /^(?:(?:still )?loading|please wait|laden|bezig met laden|even geduld|wird geladen|lädt|bitte warten|chargement|cargando|caricamento|carregando|読み込み中|加载中)(?: [^.…]{1,30})?(?:\.{2,3}|…)$|^loading$/iu;

export const saysLoading = (lines: string[]): string | null => lines.find((line) => LOADING.test(line)) ?? null;

export async function untilLoaded(page: Page): Promise<void> {
  let said: string | null = null;
  const loaded = await until(async () => {
    try {
      said = saysLoading(await readAllWords(page)) && saysLoading(await takeWords(page));
    } catch {
      said = null;
      return null;
    }
    return said === null ? true : null;
  }, PATIENCE);
  if (loaded) return;
  throw new CouldNotRun(said === null ? `Its text could not be read after ${PATIENCE / 1000} seconds, so it could not be compared.` : `It still said "${said}" after ${PATIENCE / 1000} seconds, so it could not be compared.`);
}
