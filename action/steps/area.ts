import type { Page } from 'playwright';

export type Area = Pick<Page, 'getByLabel' | 'getByPlaceholder' | 'getByRole' | 'getByText' | 'getByTitle' | 'locator'>;

export interface Named {
  text: string;
  row?: string | undefined;
}
