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
