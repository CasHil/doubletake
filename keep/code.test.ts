import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { withBrowser } from '../action/browser.ts';
import { parseCriteria, parseStep } from '../format/criteria.ts';
import { quote, translate } from './code.ts';
import { fileName, testFile } from './file.ts';

await test('a locator points at one element, and a background picture is refused', async () => {
  await withBrowser(async (browser) => {
    const page = await browser.newPage();
    const line = async (source: string): Promise<string> => {
      const step = parseStep(source);
      assert.ok(!('error' in step));
      return translate(page, step, 'http://localhost');
    };
    await page.setContent('<button>Save</button><button>Save all</button><p hidden>Done</p><p>Done</p><p>Done</p><p style="background:url(data:hero);height:9px"></p>');
    assert.equal(await line('click "Save"'), "await page.getByRole('button', { name: 'Save', exact: true }).click();");
    assert.equal(await line('click "Done"'), "await page.getByText('Done', { exact: true }).filter({ visible: true }).first().click();");
    assert.equal(await line('see "Done"'), "await expect(page.getByText('Done').filter({ visible: true }).first()).toBeVisible();");
    await assert.rejects(line('see picture "hero"'), /Can't translate `see picture "hero"`/);
  });
});

await test('text from a pull request stays text', () => {
  for (const text of ["it's", 'say "hi"', 'back\\slash', "a\\'b", 'a\\"b', "'); process.exit(); ('", '${1}`', 'a\nb', '\u2028']) {
    assert.equal(runInNewContext(quote(text)), text);
  }
  assert.equal(fileName('../../Über: the "café" page', 1), 'uber-the-cafe-page.spec.ts');
  assert.equal(fileName('価格', 2), 'criterion-2.spec.ts');
  assert.ok(fileName('long '.repeat(40), 1).length < 70);
});

await test('the file sets the browser up the way the criterion asks', () => {
  const [criterion] = parseCriteria('## Criteria\n\n1. A title\n   Given /account (phone, dark, nl, kept)\n   - Then see "Hello"\n').criteria;
  assert.ok(criterion);
  assert.equal(testFile({ criterion, lines: ['done();'], directory: '/app/tests', setup: '/app/log-in.ts' }), `import { expect, test } from '@playwright/test';
import setup from '../log-in';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'dark', locale: 'nl' });

test.beforeEach(async ({ page, context, baseURL }) => {
  await setup({ page, context, origin: baseURL ?? '', options: { phone: true, dark: true, locale: 'nl' } });
});

test('A title', async ({ page }) => {
  await page.goto('/account');
  done();
});
`);
});
