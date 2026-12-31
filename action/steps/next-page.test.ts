import assert from 'node:assert/strict';
import test from 'node:test';
import { CouldNotRun } from '../errors.ts';
import { forEach } from '../fixture/at-once.ts';
import { onHtml } from '../fixture/play.ts';
import { pageChanged, retryOnNewPage } from '../browser/page.ts';

const FORM = '<button onclick="said.textContent += this.textContent">Save</button> <label>Name <input oninput="said.textContent = value"></label> <label>Size <select oninput="said.textContent = value"><option>S</option><option>L</option></select></label> <b draggable="true" ondragend="said.textContent += this.textContent">Bill</b> <i>Paid</i> <output id="said"></output>';
const leave = "location.href = '/next'; for (const start = Date.now(); Date.now() - start < 800;);";
const MOMENTS: [name: string, isNow: string][] = [['while it is looked for', 'true'], ['while the page scrolls to it', "how.behavior === 'smooth'"], ['just before the click', "isSmooth && how.behavior === 'instant'"]];

await test('a step starts over when the app opens another page before the step did anything', async () => {
  const steps = [['click "Save"', 'Save'], ['hover "Save"', ''], ['type "Ann" into "Name"', 'Ann'], ['choose "L" from "Size"', 'L'], ['drag "Bill" to "Paid"', 'Bill']] as const;
  await forEach(MOMENTS.flatMap((moment) => steps.map((step) => [...moment, ...step] as const)), ([name, isNow, step, said]) =>
    onHtml('', async ({ page, play }) => {
      await page.route('**/next', (route) => route.fulfill({ contentType: 'text/html', body: `<h1>Next page</h1>${FORM}` }));
      await page.setContent(`${FORM}<script>
        const { scrollIntoView } = Element.prototype;
        let isSmooth = false;
        Element.prototype.scrollIntoView = function (how) {
          scrollIntoView.call(this, how);
          if (${isNow}) { ${leave} }
          isSmooth ||= how.behavior === 'smooth';
        };
      </script>`);
      await assert.doesNotReject(play(step), `${step} ${name}`);
      assert.equal(await page.locator('output').textContent(), said, `${step} ${name}`);
    }));
});

await test('a drag starts over when the app opens another page before the mouse goes down', () =>
  onHtml('', async ({ page, play }) => {
    const BOARD = '<p id="card" style="padding:20px">Anna</p><h2>Paid</h2><output id="said"></output><script>addEventListener("mousedown", () => { said.textContent = "down"; });</script>';
    await page.route('**/next', (route) => route.fulfill({ contentType: 'text/html', body: `<h1>Next page</h1>${BOARD}` }));
    await page.setContent(`${BOARD}<script>addEventListener('mousemove', () => { ${leave} }, { once: true });</script>`);
    await assert.doesNotReject(play('drag "Anna" to "Paid"'));
    assert.equal(await page.locator('output').textContent(), 'down');
  }));

await test('a field is not pressed again when that already opened another page', () =>
  onHtml('', async ({ page, play }) => {
    let presses = 0;
    await page.exposeFunction('pressed', () => { presses += 1; });
    await page.route('**/next', (route) => route.fulfill({ contentType: 'text/html', body: '<h1>Next page</h1><p onclick="pressed()">Name</p>' }));
    await page.setContent(`<p onclick="pressed(); box.focus()">Name</p><input id="box"><script>Object.defineProperty(box, 'type', { get: () => { if (document.activeElement === box) { ${leave} } return 'text'; } });</script>`);
    await assert.rejects(play('type "Ann" into "Name"'), /locator\.evaluate: /);
    assert.equal(presses, 1);
  }));

await test('a button that stayed covered until the app opened another page is pressed there', () =>
  onHtml('', async ({ page, play }) => {
    await page.route('**/next', (route) => route.fulfill({ contentType: 'text/html', body: '<h1>Next page</h1><button onclick="document.title = \'done\'">Save</button>' }));
    await page.setContent(`<button>Save</button><script>
      fetch('/hang');
      const { scrollIntoView } = Element.prototype;
      let since = Infinity;
      Element.prototype.scrollIntoView = function (how) {
        scrollIntoView.call(this, how);
        if (Date.now() - since > 4000) { ${leave} }
        if (how.behavior !== 'smooth') return;
        since = Date.now();
        document.body.insertAdjacentHTML('beforeend', '<div style="position:fixed;inset:0"></div>');
      };
    </script>`);
    await play('click "Save"');
    assert.equal(await page.title(), 'done');
  }));

await test('a step that did something is not done again on the next page', async () => {
  let times = 0;
  await assert.rejects(retryOnNewPage((acts) => {
    times += 1;
    acts(true);
    return Promise.reject(new Error('Execution context was destroyed'));
  }), /context was destroyed/);
  assert.equal(times, 1);
});

await test('a name such as "Open navigation" is not taken for a page that changes', async () => {
  await onHtml('<h1>Page</h1><button>Navigation</button><label>Navigate to <select><option>Home</option></select></label>', async ({ play }) => {
    for (const step of ['click "Open navigation"', 'hover "Open navigation"', 'type "a" into "Open navigation"', 'choose "a" from "Open navigation"']) await assert.rejects(play(step), /^Error: Nothing on the page says "Open navigation"/, step);
    await assert.rejects(play('type "Rome" into "Navigate to"'), /Write: choose "Rome" from "Navigate to"/);
  });
  for (const said of ['Execution context was destroyed, most likely because of a navigation', 'page.evaluate: Execution context was destroyed', 'locator.count: Protocol error (Runtime.callFunctionOn): Cannot find context with specified id']) assert.ok(pageChanged(new Error(said)), said);
  for (const said of ['Nothing on the page says "Execution context was destroyed".', 'locator.click: Timeout 5000ms exceeded.\n  - waiting for navigation to finish']) assert.ok(!pageChanged(new Error(said)), said);
});

await test('an app that keeps opening other pages leaves the step unchecked', async ({ mock }) => {
  mock.timers.enable({ apis: ['Date'] });
  await assert.rejects(retryOnNewPage(() => {
    mock.timers.tick(10_000);
    return Promise.reject(new Error('Execution context was destroyed'));
  }), (error) => error instanceof CouldNotRun && error.message.includes('kept opening other pages'));
});
