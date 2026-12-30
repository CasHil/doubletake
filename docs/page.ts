const SHOWN_FOR = 2000;
const FACE = `<svg viewBox="0 0 24 24" aria-hidden="true"><path class="sheets" d="M9 9h10v10H9zM5 15V5h10"/><path class="tick" d="M5 12.5l4.5 4.5L19 7.5"/></svg><span class="words"><span class="before">Copy</span><span class="after" aria-hidden="true">Copied</span></span>`;

const announcement = document.createElement('p');
announcement.className = 'announcement';
announcement.role = 'status';
document.body.append(announcement);

function selectAll(block: HTMLPreElement): void {
  getSelection()?.selectAllChildren(block);
  announcement.textContent = 'Copying failed. The code is selected, so you can copy it yourself.';
}

function copyButton(block: HTMLPreElement): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'copy';
  button.innerHTML = FACE;
  let timer = 0;
  const show = (copied: boolean): void => {
    button.toggleAttribute('data-copied', copied);
    announcement.textContent = copied ? 'Copied' : '';
  };
  button.addEventListener('click', () => {
    navigator.clipboard.writeText(block.textContent.trimEnd()).then(() => {
      clearTimeout(timer);
      show(true);
      timer = window.setTimeout(() => { show(false); }, SHOWN_FOR);
    }).catch(() => { selectAll(block); });
  });
  return button;
}

for (const block of document.querySelectorAll('pre')) block.after(copyButton(block));

const fetchClip = (part: HTMLElement): void => part.querySelectorAll('template').forEach((clip) => { clip.replaceWith(clip.content); });

function choose(choice: HTMLButtonElement): void {
  for (const other of document.querySelectorAll<HTMLButtonElement>('.choices button')) other.ariaPressed = String(other === choice);
  for (const part of document.querySelectorAll<HTMLElement>('[data-demo]')) {
    part.hidden = part.dataset['demo'] !== choice.value;
    if (!part.hidden) fetchClip(part);
  }
}

for (const choice of document.querySelectorAll<HTMLButtonElement>('.choices button')) choice.addEventListener('click', () => { choose(choice); });
addEventListener('load', () => { document.querySelectorAll<HTMLElement>('.comment').forEach(fetchClip); });

const LARGER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/></svg>View larger';
const CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>Close';

function buttonOf(face: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.innerHTML = face;
  button.addEventListener('click', onClick);
  return button;
}

function showLarge(takes: HTMLElement): void {
  const dialog = document.createElement('dialog');
  dialog.className = 'large';
  dialog.ariaLabel = 'Before and after';
  const shown = document.createElement('div');
  shown.className = 'takes';
  shown.style.cssText = takes.style.cssText;
  shown.append(...[...takes.querySelectorAll('figure')].map((figure) => figure.cloneNode(true)));
  dialog.append(buttonOf(CLOSE, () => { dialog.close(); }), shown);
  dialog.addEventListener('close', () => { dialog.remove(); });
  document.body.append(dialog);
  dialog.showModal();
}

for (const takes of document.querySelectorAll<HTMLElement>('.takes')) {
  const button = buttonOf(LARGER, () => { showLarge(takes); });
  button.className = 'enlarge';
  takes.append(button);
}

const scrollers = document.querySelectorAll<HTMLElement>('pre, .table');
const reachByKeyboard = new ResizeObserver((entries) => {
  for (const { target } of entries) {
    if (target.scrollWidth > target.clientWidth) target.setAttribute('tabindex', '0');
    else target.removeAttribute('tabindex');
  }
});
for (const scroller of scrollers) reachByKeyboard.observe(scroller);

const menu = document.getElementById('menu');
menu?.addEventListener('toggle', async () => {
  await Promise.allSettled(menu.getAnimations({ subtree: true }).map(({ finished }) => finished));
  const isOpen = menu.matches(':popover-open');
  for (const behind of document.querySelectorAll('main, .onward')) behind.toggleAttribute('inert', isOpen);
});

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
