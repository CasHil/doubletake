const SHOWN_FOR = 2000;

function copyButton(block: HTMLPreElement): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'copy';
  button.textContent = 'Copy';
  button.addEventListener('click', () => {
    void navigator.clipboard.writeText(block.textContent.trimEnd()).then(() => {
      button.textContent = 'Copied';
      setTimeout(() => { button.textContent = 'Copy'; }, SHOWN_FOR);
    });
  });
  return button;
}

for (const block of document.querySelectorAll('pre')) block.after(copyButton(block));

const places = new Map([...document.querySelectorAll<HTMLAnchorElement>('aside a')].map((link) => [link.hash.slice(1), link]));

const heightOf = (id: string): number => document.getElementById(id)?.getBoundingClientRect().top ?? Infinity;

let jump = { id: '', scrolled: -1 };

function markPlace(): void {
  const top = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) + 1;
  const left = document.documentElement.scrollHeight - innerHeight - scrollY;
  const line = top + (innerHeight - top) * Math.max(0, 1 - left / innerHeight);
  const passed = [...places.keys()].filter((id) => heightOf(id) <= line);
  if (jump.scrolled !== scrollY) jump = { id: '', scrolled: -1 };
  const here = jump.id || passed.at(-1);
  for (const [id, link] of places) link.toggleAttribute('data-here', id === here);
}

function markJump(id = location.hash.slice(1)): void {
  const inView = heightOf(id) >= 0 && heightOf(id) < innerHeight;
  jump = { id, scrolled: inView ? scrollY : -1 };
  markPlace();
}

addEventListener('scroll', markPlace, { passive: true });
addEventListener('hashchange', () => { markJump(); });
addEventListener('load', () => { markJump(); });
for (const [id, link] of places) link.addEventListener('click', () => { setTimeout(() => { markJump(id); }); });

function fetchOtherPages(): void {
  const others = document.querySelectorAll<HTMLAnchorElement>('nav li a:not([aria-current])');
  for (const { href } of others) void fetch(href, { priority: 'low' }).catch(() => undefined);
}

addEventListener('load', fetchOtherPages);
