import DOMPurify from 'dompurify';
import katex from 'katex';
import MarkdownIt from 'markdown-it';
import footnote from 'markdown-it-footnote';
import taskLists from 'markdown-it-task-lists';
import Prism from 'prismjs';

import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-jsx';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-tsx';
import 'prismjs/components/prism-json';
import 'prismjs/components/prism-bash';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-rust';
import 'prismjs/components/prism-go';
import 'prismjs/components/prism-sql';
import 'prismjs/components/prism-yaml';
import 'prismjs/components/prism-markdown';
import 'prismjs/components/prism-diff';
import 'prismjs/components/prism-c';
import 'prismjs/components/prism-cpp';
import 'prismjs/components/prism-csharp';
import 'prismjs/components/prism-java';
import 'prismjs/components/prism-ruby';
import 'prismjs/components/prism-swift';
import 'prismjs/components/prism-kotlin';

import type { DirMode } from '../state/types';

export interface TocEntry {
  id: string;
  level: number;
  text: string;
}

export interface RenderedDocument {
  html: string;
  headings: TocEntry[];
  taskCount: number;
  wordCount: number;
  readingMinutes: number;
}

export interface RenderOptions {
  dirMode: DirMode;
  copyLabel: string;
}

/* ------------------------------------------------------------------ *
 * Math: compact inline/block rules. No AST walk over the whole file.
 * ------------------------------------------------------------------ */

interface InlineStateLike {
  src: string;
  pos: number;
  push(type: string, tag: string, nesting: number): { content: string };
}

interface BlockStateLike {
  src: string;
  bMarks: number[];
  tShift: number[];
  eMarks: number[];
  line: number;
  push(
    type: string,
    tag: string,
    nesting: number,
  ): { content: string; block: boolean; map: [number, number] };
}

const mathInline = (state: InlineStateLike, silent: boolean): boolean => {
  if (state.src.charCodeAt(state.pos) !== 0x24) return false; // $
  if (state.src.charCodeAt(state.pos + 1) === 0x24) return false; // let $$ go to the block rule

  const max = state.src.length;
  let end = state.pos + 1;
  let found = false;

  while (end < max) {
    const code = state.src.charCodeAt(end);
    if (code === 0x5c) {
      end += 2;
      continue;
    }
    if (code === 0x0a) break;
    if (code === 0x24) {
      found = true;
      break;
    }
    end += 1;
  }

  if (!found) return false;
  const raw = state.src.slice(state.pos + 1, end);
  // `$100 and $200` is currency, not math: refuse padded delimiters.
  if (!raw || raw.trim() !== raw) return false;

  if (!silent) {
    const token = state.push('math_inline', '', 0);
    token.content = raw;
  }
  state.pos = end + 1;
  return true;
};

const mathBlock = (
  state: BlockStateLike,
  startLine: number,
  endLine: number,
  silent: boolean,
): boolean => {
  const at = (values: number[], index: number): number => values[index] ?? 0;
  let pos = at(state.bMarks, startLine) + at(state.tShift, startLine);
  let max = at(state.eMarks, startLine);
  const first = state.src.slice(pos, max);
  if (!/^\s*\$\$/.test(first)) return false;

  let content = first.replace(/^\s*\$\$\s*/, '');
  let next = startLine;

  if (content.includes('$$')) {
    content = content.split('$$', 1)[0] ?? '';
  } else {
    while (next + 1 < endLine) {
      next += 1;
      pos = at(state.bMarks, next) + at(state.tShift, next);
      max = at(state.eMarks, next);
      const line = state.src.slice(pos, max);
      if (line.includes('$$')) {
        content += `\n${line.split('$$', 1)[0] ?? ''}`;
        break;
      }
      content += `\n${line}`;
    }
    if (
      next + 1 >= endLine &&
      !state.src.slice(at(state.bMarks, next) + at(state.tShift, next), at(state.eMarks, next)).includes('$$')
    ) {
      return false;
    }
  }

  if (silent) return true;

  const token = state.push('math_block', '', 0);
  token.block = true;
  token.content = content.trim();
  token.map = [startLine, next + 1];
  state.line = next + 1;
  return true;
};

const markdown = new MarkdownIt({
  html: false, // raw HTML from a file is never trusted
  linkify: true,
  typographer: true,
  breaks: false,
})
  .use(footnote)
  .use(taskLists, { enabled: true });

markdown.inline.ruler.after('escape', 'math_inline', mathInline as never);
markdown.block.ruler.before('fence', 'math_block', mathBlock as never);

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function typeset(source: string, displayMode: boolean): string {
  try {
    return katex.renderToString(source, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      output: 'htmlAndMathml',
    });
  } catch {
    return `<span class="math-fallback">${escapeHtml(source)}</span>`;
  }
}

markdown.renderer.rules.math_inline = (tokens, idx) => typeset(tokens[idx]?.content ?? '', false);
markdown.renderer.rules.math_block = (tokens, idx) =>
  `<div class="math-block" dir="ltr">${typeset(tokens[idx]?.content ?? '', true)}</div>`;

/* ------------------------------------------------------------------ *
 * Obsidian callouts
 * ------------------------------------------------------------------ */

const CALLOUT_KINDS = [
  'NOTE',
  'TIP',
  'IMPORTANT',
  'WARNING',
  'CAUTION',
  'QUOTE',
  'ABSTRACT',
  'SUMMARY',
  'TLDR',
  'EXAMPLE',
  'BUG',
  'QUESTION',
  'FAILURE',
  'MISSING',
  'ERROR',
  'DANGER',
] as const;

type CalloutKind = (typeof CALLOUT_KINDS)[number];

const CALLOUT_ALIASES: Record<string, CalloutKind> = {
  SUMMARY: 'ABSTRACT',
  TLDR: 'ABSTRACT',
  CHECK: 'TIP',
  DONE: 'TIP',
  FAIL: 'FAILURE',
  FAILING: 'FAILURE',
};

const CALLOUT_LABELS: Record<CalloutKind, string> = {
  NOTE: 'Note',
  TIP: 'Tip',
  IMPORTANT: 'Important',
  WARNING: 'Warning',
  CAUTION: 'Caution',
  QUOTE: 'Quote',
  ABSTRACT: 'Abstract',
  SUMMARY: 'Summary',
  TLDR: 'TL;DR',
  EXAMPLE: 'Example',
  BUG: 'Bug',
  QUESTION: 'Question',
  FAILURE: 'Failure',
  MISSING: 'Missing',
  ERROR: 'Error',
  DANGER: 'Danger',
};

const CALLOUT_ICONS: Record<string, string> = {
  note: '<path d="M12 8h.01M11 12h1v5h1"/>',
  tip: '<path d="M9 18h6m-5 3h4m-5-6c0-2.2-2-3.3-2-6a5 5 0 0 1 10 0c0 2.7-2 3.8-2 6"/>',
  important: '<path d="M12 3 4 7v5c0 5 3.4 8 8 9 4.6-1 8-4 8-9V7z"/><path d="M12 8v5m0 3h.01"/>',
  warning: '<path d="M12 4 2.8 20h18.4z"/><path d="M12 10v4m0 3h.01"/>',
  caution: '<path d="M12 4 2.8 20h18.4z"/><path d="M12 10v4m0 3h.01"/>',
  quote: '<path d="M8 11H5a2 2 0 0 1 0-4h2V5H4m13 6h-3a2 2 0 0 1 0-4h2V5h-3"/>',
  abstract: '<path d="M5 6h14M5 12h14M5 18h9"/>',
  example: '<path d="M5 6h14M5 12h9M5 18h14"/>',
  bug: '<path d="M9 8a3 3 0 0 1 6 0m-9 4h12v3a6 6 0 0 1-12 0zM4 12 3 9m17 3 1-3"/>',
  question: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.6 2.6 0 1 1 3.8 2.3c-.9.5-1.3 1-1.3 2m0 3h.01"/>',
  failure: '<circle cx="12" cy="12" r="9"/><path d="m8.5 8.5 7 7m0-7-7 7"/>',
  missing: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5m0 3h.01"/>',
  error: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5m0 3h.01"/>',
  danger: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 4h.01"/>',
};

function normalizeCalloutKind(raw: string): CalloutKind {
  const upper = raw.toUpperCase();
  return CALLOUT_ALIASES[upper] ?? (CALLOUT_KINDS.find((kind) => kind === upper) ?? 'NOTE');
}

function decorateCallouts(root: HTMLElement): void {
  root.querySelectorAll('blockquote').forEach((quote) => {
    const first = quote.firstElementChild;
    if (!first) return;

    const lines = (first.textContent ?? '').split('\n');
    const match = /^\s*\[!([A-Za-z]+)\]([+-]?)\s*(.*)$/.exec(lines[0] ?? '');
    if (!match) return;

    const rawKind = match[1] ?? 'NOTE';
    const kind = normalizeCalloutKind(rawKind);
    const fold = match[2] ?? '';
    const title = (match[3] ?? '').trim();
    const remainingBody = lines.slice(1).join('\n').trim();

    quote.classList.add('callout', `callout-${kind.toLowerCase()}`);
    quote.setAttribute('data-callout', kind.toLowerCase());
    if (fold === '-') quote.setAttribute('data-collapsed', 'true');

    const header = document.createElement('div');
    header.className = 'callout-header';
    header.setAttribute('role', 'button');
    header.setAttribute('tabindex', '0');
    header.setAttribute('aria-expanded', fold === '-' ? 'false' : 'true');

    const icon = document.createElement('span');
    icon.className = 'callout-icon';
    icon.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CALLOUT_ICONS[kind.toLowerCase()] ?? CALLOUT_ICONS.note}</svg>`;

    const label = document.createElement('span');
    label.className = 'callout-label';
    label.textContent = title
      ? `${CALLOUT_LABELS[kind]} · ${title}`
      : CALLOUT_LABELS[kind];

    const chevron = document.createElement('span');
    chevron.className = 'callout-chevron';
    chevron.textContent = fold ? '▾' : '';

    header.append(icon, label, chevron);
    quote.prepend(header);

    // Only the first line is the callout title; the rest is its body.
    first.textContent = remainingBody;
    if (!remainingBody) first.remove();

    if (fold === '-') {
      Array.from(quote.children).forEach((child) => {
        if (child !== header) (child as HTMLElement).hidden = true;
      });
    }
  });
}

/* ------------------------------------------------------------------ *
 * Code highlighting
 * ------------------------------------------------------------------ */

const LANGUAGE_ALIASES: Record<string, string> = {
  ts: 'typescript',
  typescript: 'typescript',
  js: 'javascript',
  javascript: 'javascript',
  jsx: 'jsx',
  tsx: 'tsx',
  py: 'python',
  python: 'python',
  rs: 'rust',
  rust: 'rust',
  sh: 'bash',
  shell: 'bash',
  bash: 'bash',
  console: 'bash',
  yml: 'yaml',
  yaml: 'yaml',
  md: 'markdown',
  markdown: 'markdown',
  csharp: 'csharp',
  'c#': 'csharp',
  cpp: 'cpp',
  'c++': 'cpp',
  diff: 'diff',
  sql: 'sql',
  go: 'go',
  java: 'java',
  json: 'json',
  ruby: 'ruby',
  swift: 'swift',
  kotlin: 'kotlin',
};

function decorateCode(root: HTMLElement, copyLabel: string): void {
  root.querySelectorAll<HTMLElement>('pre').forEach((pre) => {
    const code = pre.querySelector('code');
    if (!code) return;

    const classes = Array.from(code.classList);
    const raw = classes
      .map((name) => /^language-(.+)$/.exec(name)?.[1] ?? /^lang-(.+)$/.exec(name)?.[1] ?? '')
      .find((name) => name.length > 0) ?? '';
    const language = LANGUAGE_ALIASES[raw.toLowerCase()];

    if (language && Prism.languages[language]) {
      try {
        code.innerHTML = Prism.highlight(code.textContent ?? '', Prism.languages[language], language);
      } catch {
        // Keep the escaped plain text if a grammar unexpectedly fails.
      }
    }

    const wrapper = document.createElement('div');
    wrapper.className = 'code-block';
    pre.parentNode?.insertBefore(wrapper, pre);
    wrapper.append(pre);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'code-copy';
    button.dataset.codeCopy = '';
    button.setAttribute('aria-label', copyLabel);
    button.title = copyLabel;
    button.textContent = copyLabel;
    wrapper.append(button);
  });
}

/* ------------------------------------------------------------------ *
 * Public renderer
 * ------------------------------------------------------------------ */

const BLOCKS = 'p, h1, h2, h3, h4, h5, h6, li, blockquote, td, th, dd, dt, figcaption, .callout-header';
const CODE = 'pre, code, kbd, samp';

export function renderMarkdown(source: string, options: RenderOptions): RenderedDocument {
  const safe = DOMPurify.sanitize(markdown.render(source ?? ''), {
    USE_PROFILES: { html: true, mathMl: true, svg: true, svgFilters: true },
    ADD_TAGS: ['input'],
    ADD_ATTR: [
      'target',
      'rel',
      'type',
      'checked',
      'disabled',
      'data-task-index',
      'aria-expanded',
      'loading',
    ],
    FORBID_TAGS: ['form', 'iframe', 'object', 'embed'],
  });

  const fragment = document.createElement('div');
  fragment.innerHTML = safe;

  decorateCallouts(fragment);
  decorateCode(fragment, options.copyLabel);

  fragment.querySelectorAll(BLOCKS).forEach((node) => {
    node.setAttribute('dir', options.dirMode === 'auto' ? 'auto' : options.dirMode);
  });
  fragment.querySelectorAll(CODE).forEach((node) => node.setAttribute('dir', 'ltr'));
  fragment.querySelectorAll('.katex').forEach((node) => node.setAttribute('dir', 'ltr'));

  fragment.querySelectorAll<HTMLElement>('a[href]').forEach((node) => {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  });

  // Images start empty; MarkdownView resolves relative paths through Rust.
  fragment.querySelectorAll<HTMLImageElement>('img').forEach((image) => {
    const raw = image.getAttribute('src') ?? '';
    image.setAttribute('loading', 'lazy');
    if (raw && !/^(data:|blob:|asset:|https?:)/i.test(raw)) {
      image.dataset.mdSrc = raw;
      image.removeAttribute('src');
    }
    if (!image.getAttribute('alt')) image.setAttribute('alt', '');
  });

  const headings: TocEntry[] = [];
  fragment.querySelectorAll<HTMLElement>('h1, h2, h3, h4').forEach((heading, index) => {
    const id = `section-${index + 1}`;
    heading.id = id;
    headings.push({
      id,
      level: Number(heading.tagName.slice(1)),
      text: (heading.textContent ?? '').trim() || `§ ${index + 1}`,
    });
  });

  const taskInputs = fragment.querySelectorAll<HTMLInputElement>('input.task-list-item-checkbox');
  taskInputs.forEach((input, index) => {
    input.dataset.taskIndex = String(index);
  });

  const trimmed = (source ?? '').trim();
  const wordCount = trimmed ? trimmed.split(/\s+/u).length : 0;

  return {
    html: fragment.innerHTML,
    headings,
    taskCount: taskInputs.length,
    wordCount,
    readingMinutes: wordCount === 0 ? 0 : Math.max(1, Math.ceil(wordCount / 220)),
  };
}

export function toggleNthTask(source: string, index: number): string {
  let seen = -1;
  return source
    .split('\n')
    .map((line) => {
      const match = /^(\s*(?:[-*+]|\d+[.)])\s+)\[([ xX])\]/.exec(line);
      if (!match) return line;
      seen += 1;
      if (seen !== index) return line;
      const checked = match[2]?.toLowerCase() === 'x';
      return `${match[1]}[${checked ? ' ' : 'x'}]${line.slice(match[0].length)}`;
    })
    .join('\n');
}
