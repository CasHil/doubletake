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

function markPlace(): void {
  const passed = [...places.keys()].filter((id) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) < innerHeight / 3);
  for (const [id, link] of places) link.toggleAttribute('data-here', id === passed.at(-1));
}

addEventListener('scroll', markPlace, { passive: true });
markPlace();
