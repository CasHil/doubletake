import { codeBlock } from './code.ts';
import { firstPageDemos, type FirstPageDemo } from './first-page.ts';

const CLIP = 'width="1296" height="636"';
const PREVIEW = 'width="640" height="392"';

const SHOWN: Record<FirstPageDemo['slug'], { name: string; alt: string }> = {
  'dark-mode': { name: 'Dark mode', alt: 'Before: a to-do list without a dark mode button. After: a click on Dark mode turns the to-do list dark.' },
  undo: { name: 'Undo', alt: 'Before: someone deletes a mail, and it is gone. After: the same click offers Undo, which brings the mail back.' },
  'log-in': { name: 'Log-in error', alt: 'Before: nothing happens after a wrong password. After: the page says Wrong password.' },
};

const onlyFirst = (place: number): string => (place === 0 ? '' : ' hidden');

function comment({ slug, title }: FirstPageDemo, place: number): string {
  const clip = `<picture><source media="(prefers-reduced-motion: reduce)" srcset="images/${slug}-still.webp"><img src="images/${slug}.webp" ${CLIP} alt="${SHOWN[slug].alt}"></picture>`;
  return `<div class="comment" data-demo="${slug}"${onlyFirst(place)}>
<p class="who"><b>github-actions</b> <span>bot</span> commented</p>
<h2><i>✅</i> 1. ${title}: pass</h2>
<div class="sides"><p>Before</p><p>After</p>${place === 0 ? clip : `<template>${clip}</template>`}</div>
</div>`;
}

const choice = ({ slug }: FirstPageDemo, place: number): string =>
  `<button type="button" value="${slug}" aria-pressed="${place === 0}"><img src="images/${slug}-preview.webp" ${PREVIEW} alt=""><span>${SHOWN[slug].name}</span></button>`;

export const gallery = `<div class="gallery">
${firstPageDemos.map(comment).join('\n')}
<div class="choices" role="group" aria-label="Example">
${firstPageDemos.map(choice).join('\n')}
</div>
</div>`;

const block = ({ criteria }: FirstPageDemo): string => codeBlock(criteria, 'md');

export function withCriteriaOfChoice(content: string): string {
  const [first] = firstPageDemos.map(block);
  if (first === undefined || !content.includes(first)) throw new Error('docs/pages/index.md should show the criteria of the first demo in docs/first-page.ts.');
  return content.replace(first, () => firstPageDemos.map((demo, place) => `<div data-demo="${demo.slug}"${onlyFirst(place)}>\n${block(demo)}</div>`).join('\n'));
}
