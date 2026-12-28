import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import type { Browser, Page } from 'playwright';
import { withBrowser } from '../action/browser/launch.ts';
import { runStep } from '../action/steps/steps.ts';
import { parseStep, type Step } from '../format/criteria.ts';
import { translate } from './code.ts';

const FORMS: [name: string, html: string, step: string, holds: string][] = [
  ['an empty field', '<label>A <input></label>', 'type "8" into "A"', '8'],
  ['a filled field', '<label>A <input value="4"></label>', 'type "8" into "A"', '8'],
  ['a filled field made empty', '<label>A <input value="4"></label>', 'type "" into "A"', ''],
  ['a number', '<label>A <input type="number" value="4"></label>', 'type "8" into "A"', '8'],
  ['several lines of text', '<label>A <textarea>one\ntwo</textarea></label>', 'type "8" into "A"', '8'],
  ['a password', '<label>A <input type="password" value="old"></label>', 'type "8" into "A"', '8'],
  ['a field that unlocks when you click it', '<label>A <input readonly value="4" onfocus="this.removeAttribute(\'readonly\')"></label>', 'type "8" into "A"', '8'],
  ['a field that opens a moment later', '<p onclick="setTimeout(() => { box.hidden = false; box.focus(); }, 500)">A</p><input id="box" hidden value="4">', 'type "8" into "A"', '8'],
  ['a field found by its placeholder', '<input placeholder="A" value="4">', 'type "8" into "A"', '8'],
  ['a field next to a button with its name', '<button aria-label="A">x</button><input aria-label="A" value="4">', 'type "8" into "A"', '8'],
  ['a hidden copy of the field', '<div hidden><input aria-label="A" value="no"></div><input aria-label="A" value="4">', 'type "8" into "A"', 'no,8'],
  ['a text that opens the field', '<p onclick="box.hidden = !box.hidden; box.focus()">A</p><input id="box" hidden value="4">', 'type "8" into "A"', '8'],
  ['a text that turns into the field', '<p onclick="const box = document.createElement(\'input\'); this.replaceWith(box); box.focus()">A</p>', 'type "8" into "A"', '8'],
  ['a text that moves to the field', '<p onclick="box.focus()">A</p><input id="box" value="4">', 'type "8" into "A"', '8'],
  ['a text that says exactly the name, before a field that only contains it', '<p onclick="box.focus()">A</p><input id="box"><label>Aunt <input value="old"></label>', 'type "8" into "A"', '8,old'],
  ['a field next to a button that says exactly its name', '<input placeholder="A setting"><button onclick="document.body.innerHTML = null">A</button>', 'type "8" into "A"', '8'],
  ['a heading before a drop-down with a longer name', '<h2>A</h2><label>A, in cm <select><option>S</option><option>L</option></select></label>', 'choose "L" from "A"', 'L'],
  ['an editor that shows its placeholder itself', '<div id="box" contenteditable style="position:relative;height:40px" oninput="said.value = innerText"><span style="pointer-events:none">A</span></div><input id="said">', 'type "8" into "A"', '8'],
  ['a field that only knows keys', '<label>A <input value="4" onkeydown="this.dataset.key = event.key" oninput="if (this.dataset.key !== \'8\') value = \'\'"></label>', 'type "8" into "A"', '8'],
  ['a field with a mask', '<label>A <input value="4" oninput="value = value.replace(/\\D/g, \'\')"></label>', 'type "8x" into "A"', '8'],
  ['a date', '<label>A <input type="date" value="2020-01-01"></label>', 'type "2026-12-31" into "A"', '2026-12-31'],
  ['a date reached through a label with other text', '<label><span>A</span> <span>*</span> <input type="date" value="2020-01-01"></label>', 'type "2026-12-31" into "A"', '2026-12-31'],
  ['a text that opens a date', '<p onclick="box.hidden = false; box.focus()">A</p><input id="box" hidden type="date">', 'type "2026-12-31" into "A"', '2026-12-31'],
  ['a text that moves to a colour', '<p onclick="box.focus()">A</p><input id="box" type="color">', 'type "#ff8800" into "A"', '#ff8800'],
  ['a colour', '<label>A <input type="color"></label>', 'type "#ff8800" into "A"', '#ff8800'],
  ['a field after a loose label', '<label>A</label><div><input value="4"></div>', 'type "8" into "A"', '8'],
  ['the button that is not disabled', '<input value="4"><button disabled>A</button><button onclick="document.querySelector(`input`).value = 8">A</button>', 'click "A"', '8'],
  ['a button with a title', '<style>button::before { content: "x" }</style><input value="4"><button title="A" onclick="document.querySelector(`input`).value = 8"></button>', 'click "A"', '8'],
  ['two buttons with the same title', '<style>button::before { content: "x" }</style><input value="4"><button title="A" onclick="document.querySelector(`input`).value = 8"></button><button title="A"></button>', 'click "A"', '8'],
  ['a button with the title of a disabled one before it', '<style>button::before { content: "x" }</style><input value="4"><button title="A" disabled></button><button title="A" onclick="document.querySelector(`input`).value = 8"></button>', 'click "A"', '8'],
  ['a button in a part with the same title', '<style>button::before { content: "x" }</style><input value="4"><section title="A"><button title="A" onclick="document.querySelector(`input`).value = 8"></button></section>', 'click "A"', '8'],
  ['a field after a loose label in bold', '<p>A</p><label><b>A</b> *</label><input value="4"><label>Age</label><input>', 'type "8" into "A"', '8,'],
  ['a drop-down after a loose label', '<label>A</label><select><option>S</option><option>L</option></select>', 'choose "L" from "A"', 'L'],
  ['a drop-down after the field with that name', '<label for="n">A</label><input id="n" value="4"><select><option>S</option><option>L</option></select>', 'choose "L" from "A"', '4,L'],
  ['a drop-down', '<label>A <select><option>S</option><option>L</option></select></label>', 'choose "L" from "A"', 'L'],
  ['an option with a disabled namesake', '<label>A <select><option disabled value="gone">L</option><option value="free">L</option></select></label>', 'choose "L" from "A"', 'free'],
  ['an option with a hidden namesake', '<label>A <select><option hidden value="gone">L</option><option value="free">L</option></select></label>', 'choose "L" from "A"', 'free'],
  ['two options with one name', '<label>A <select><option>S</option><option value="one">L</option><option value="two">L</option></select></label>', 'choose "L" from "A"', 'one'],
  ['a drop-down with spaces in its options', '<label>A <select><option>S</option><option value="big">  Extra\n large </option></select></label>', 'choose "Extra large" from "A"', 'big'],
  ['a drop-down next to a button with its name', '<button aria-label="A">x</button><select aria-label="A"><option>S</option><option>L</option></select>', 'choose "L" from "A"', 'L'],
  ['a drop-down after one with a longer name', '<label>Main A <select><option>-</option><option>L</option></select></label><label>A <select><option>-</option><option>L</option></select></label>', 'choose "L" from "A"', '-,L'],
  ['a drop-down after one with a longer name that lacks the option', '<label>Main A <select><option>-</option></select></label><label>A <select><option>-</option><option>L</option></select></label>', 'choose "L" from "A"', '-,L'],
  ['a list after one with a longer name', '<label>Main A <select size="2"><option>-</option><option>L</option></select></label><label>A <select size="2"><option>-</option><option>L</option></select></label>', 'choose "L" from "A"', ',L'],
  ['several lines of text after a field with a longer name', '<label>Private A <textarea>one</textarea></label><label>A <textarea>two</textarea></label>', 'type "8" into "A"', 'one,8'],
];

const stepFrom = (source: string): Step => {
  const step = parseStep(source);
  assert.ok(!('error' in step));
  return step;
};

const values = (page: Page): Promise<string> =>
  page.locator('input, textarea, select').evaluateAll((fields) => fields.map((field) => ('value' in field ? field.value : '')).join(','));

async function pageWith(browser: Browser, html: string): Promise<Page> {
  const page = await browser.newPage();
  page.setDefaultTimeout(2000);
  await page.setContent(html);
  return page;
}

async function replay(page: Page, lines: string[]): Promise<void> {
  await runInNewContext(`(async () => { ${lines.join('\n')} })()`, { page });
}

await test('a form step does the same as a step and as a kept test', () =>
  withBrowser(async (browser) => {
    for (const [name, html, source, holds] of FORMS) {
      const step = stepFrom(source);
      const played = await pageWith(browser, html);
      await runStep(played, step, 'http://localhost');
      assert.equal(await values(played), holds, name);
      const translated = await pageWith(browser, html);
      const lines = await translate(translated, step, { origin: 'http://localhost', typing: 'keys' });
      const kept = await pageWith(browser, html);
      await replay(kept, lines);
      assert.equal(await values(kept), holds, `${name}, kept as:\n${lines.join('\n')}`);
      for (const page of [played, translated, kept]) await page.close();
    }
  }));
