import { createCssVariablesTheme, createHighlighterCoreSync } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import html from 'shiki/langs/html.mjs';
import sh from 'shiki/langs/sh.mjs';
import ts from 'shiki/langs/ts.mjs';
import yaml from 'shiki/langs/yaml.mjs';

const highlighter = createHighlighterCoreSync({
  themes: [createCssVariablesTheme({ name: 'site', variablePrefix: '--code-' })],
  langs: [html, sh, ts, yaml],
  engine: createJavaScriptRegexEngine(),
});

const NAMES: Record<string, string> = { html: 'HTML', md: 'Markdown', sh: 'Terminal', text: 'Text', ts: 'TypeScript', yaml: 'YAML' };
const STEP = /^(\s*(?:- )?)(Given|When|Then|And|But)\b(.*)$/;

const escape = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const quoted = (text: string): string => escape(text).replace(/"[^"]*"/g, '<span class="quoted">$&</span>');

function criteriaLine(line: string): string {
  const [, indent, keyword, rest] = STEP.exec(line) ?? [];
  if (keyword !== undefined) return `${indent}<span class="keyword">${keyword}</span>${quoted(rest ?? '')}`;
  return /^(#|\d+\. )/.test(line) ? `<span class="title">${escape(line)}</span>` : escape(line);
}

const isCriteria = (text: string): boolean => text.split('\n').some((line) => line === '## Criteria' || STEP.test(line));

function lines(text: string, language: string): string {
  if (isCriteria(text)) return text.split('\n').map(criteriaLine).join('\n');
  if (!highlighter.getLoadedLanguages().includes(language)) return escape(text);
  return highlighter.codeToHtml(text, { lang: language, theme: 'site', structure: 'inline' }).replaceAll('<br>', '\n');
}

export function codeBlock(text: string, language = 'text'): string {
  const name = isCriteria(text) ? 'Criteria' : (NAMES[language] ?? language);
  return `<div class="code"><p class="language">${name}</p><pre tabindex="0"><code class="language-${language}">${lines(text, language)}</code></pre></div>\n`;
}

const FITS_ON_A_LINE = 24;

export const inlineCode = (text: string): string => `<code${text.length <= FITS_ON_A_LINE ? ' class="whole"' : ''}>${escape(text)}</code>`;
