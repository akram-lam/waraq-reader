import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type MouseEvent,
  type KeyboardEvent,
  type MutableRefObject,
  type RefObject,
  type UIEvent,
} from 'react';

import { translate } from '../i18n/strings';
import { resolveImageSrc } from '../lib/ipc';
import type { RenderedDocument } from '../lib/markdown';
import { useReader } from '../state/ReaderContext';
import type { Tab } from '../state/types';

interface Props {
  tab: Tab;
  doc: RenderedDocument;
  scrollRef: RefObject<HTMLDivElement | null>;
  positions: MutableRefObject<Map<string, number>>;
  query: string;
  activeMatch: number;
  onMatchCount: (count: number) => void;
  onActiveHeading: (id: string) => void;
  onTaskToggle: (index: number) => void;
}

const imageCache = new Map<string, string>();
const MAX_MARKS = 500;

export function MarkdownView({
  tab,
  doc,
  scrollRef,
  positions,
  query,
  activeMatch,
  onMatchCount,
  onActiveHeading,
  onTaskToggle,
}: Props) {
  const { state } = useReader();
  const articleRef = useRef<HTMLElement>(null);
  const marksRef = useRef<HTMLElement[]>([]);
  const scheduled = useRef(false);
  const copyLabel = translate(state.preferences.language, 'copy');
  const copiedLabel = translate(state.preferences.language, 'copied');

  // Restore on tab switch, external update, theme, or direction change.
  useLayoutEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTop = positions.current.get(tab.path) ?? 0;
  }, [tab.path, doc.html, scrollRef, positions]);

  // Resolve neighbouring images through Rust's single-file asset allowance.
  useEffect(() => {
    let alive = true;
    const root = articleRef.current;
    if (!root) return;

    root.querySelectorAll<HTMLImageElement>('img[data-md-src]').forEach((image) => {
      const raw = image.dataset.mdSrc ?? '';
      const key = `${tab.path}\u0000${raw}`;
      const cached = imageCache.get(key);
      if (cached) {
        image.src = cached;
        return;
      }
      void resolveImageSrc(raw, tab.path).then((url) => {
        if (!alive) return;
        if (!url) {
          image.style.display = 'none';
          return;
        }
        imageCache.set(key, url);
        image.src = url;
      });
    });

    return () => {
      alive = false;
    };
  }, [doc.html, tab.path]);

  // Highlight matches with real <mark> elements. User text is never inserted
  // as HTML, and the number of marks is capped on very large documents.
  useEffect(() => {
    const root = articleRef.current;
    if (!root) return;

    marksRef.current.forEach((mark) => {
      const parent = mark.parentNode;
      if (!parent) return;
      parent.replaceChild(document.createTextNode(mark.textContent ?? ''), mark);
      parent.normalize();
    });
    marksRef.current = [];

    const needle = query.trim().toLocaleLowerCase();
    if (!needle) {
      onMatchCount(0);
      return;
    }

    const textNodes: Text[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent || parent.closest('mark, script, style, .katex, .code-copy')) {
          return NodeFilter.FILTER_REJECT;
        }
        return (node.textContent ?? '').toLocaleLowerCase().includes(needle)
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_REJECT;
      },
    });

    let current: Node | null = walker.nextNode();
    while (current && textNodes.length < MAX_MARKS) {
      textNodes.push(current as Text);
      current = walker.nextNode();
    }

    const matches: HTMLElement[] = [];
    for (const node of textNodes) {
      if (matches.length >= MAX_MARKS) break;
      const text = node.textContent ?? '';
      const lower = text.toLocaleLowerCase();
      const fragment = document.createDocumentFragment();
      let from = 0;
      let found = lower.indexOf(needle, from);

      while (found !== -1 && matches.length < MAX_MARKS) {
        if (found > from) fragment.append(document.createTextNode(text.slice(from, found)));
        const mark = document.createElement('mark');
        mark.className = 'search-hit';
        mark.textContent = text.slice(found, found + needle.length);
        fragment.append(mark);
        matches.push(mark);
        from = found + needle.length;
        found = lower.indexOf(needle, from);
      }

      if (matches.length === 0) continue;
      if (from < text.length) fragment.append(document.createTextNode(text.slice(from)));
      node.parentNode?.replaceChild(fragment, node);
    }

    marksRef.current = matches;
    onMatchCount(matches.length);
  }, [doc.html, query, onMatchCount]);

  useEffect(() => {
    marksRef.current.forEach((mark, index) => {
      mark.classList.toggle('search-hit-active', index === activeMatch);
    });
    marksRef.current[activeMatch]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [activeMatch, doc.html, query]);

  const toggleCallout = useCallback((header: HTMLElement): void => {
    const callout = header.closest<HTMLElement>('.callout');
    if (!callout) return;
    const collapsed = callout.getAttribute('data-collapsed') === 'true';
    if (collapsed) {
      callout.removeAttribute('data-collapsed');
      Array.from(callout.children).forEach((child) => {
        if (child !== header) (child as HTMLElement).hidden = false;
      });
      header.setAttribute('aria-expanded', 'true');
    } else {
      callout.setAttribute('data-collapsed', 'true');
      Array.from(callout.children).forEach((child) => {
        if (child !== header) (child as HTMLElement).hidden = true;
      });
      header.setAttribute('aria-expanded', 'false');
    }
  }, []);

  const handleClick = (event: MouseEvent<HTMLElement>): void => {
    const target = event.target as HTMLElement;

    const copyButton = target.closest<HTMLButtonElement>('button[data-code-copy]');
    if (copyButton) {
      const text = copyButton.parentElement?.querySelector('code')?.textContent ?? '';
      void navigator.clipboard.writeText(text).then(() => {
        copyButton.textContent = copiedLabel;
        window.setTimeout(() => {
          copyButton.textContent = copyLabel;
        }, 1100);
      }).catch(() => {
        // Clipboard can be unavailable in a hardened webview; fail quietly.
      });
      return;
    }

    const calloutHeader = target.closest<HTMLElement>('.callout-header');
    if (calloutHeader) {
      toggleCallout(calloutHeader);
      return;
    }

    const checkbox = target.closest<HTMLInputElement>('input[data-task-index]');
    if (checkbox) {
      const index = Number(checkbox.dataset.taskIndex);
      if (Number.isFinite(index)) onTaskToggle(index);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const header = (event.target as HTMLElement).closest<HTMLElement>('.callout-header');
    if (!header) return;
    event.preventDefault();
    toggleCallout(header);
  };

  const rememberScroll = (event: UIEvent<HTMLDivElement>): void => {
    const node = event.currentTarget;
    positions.current.set(tab.path, node.scrollTop);
    if (scheduled.current) return;
    scheduled.current = true;

    window.requestAnimationFrame(() => {
      scheduled.current = false;
      const root = scrollRef.current;
      if (!root) return;
      const top = root.getBoundingClientRect().top;
      let active = '';
      root.querySelectorAll<HTMLElement>('h1[id], h2[id], h3[id], h4[id]').forEach((heading) => {
        if (heading.getBoundingClientRect().top - top <= 140) active = heading.id;
      });
      onActiveHeading(active);
    });
  };

  return (
    <div
      ref={scrollRef}
      onScroll={rememberScroll}
      className="reader-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain"
    >
      {tab.error ? (
        <div className="mx-auto mt-10 w-[min(72ch,100%)] rounded-xl border border-line bg-surface px-5 py-4 text-sm text-muted">
          {tab.error}
        </div>
      ) : null}

      <article
        ref={articleRef}
        dir={state.preferences.dirMode === 'auto' ? undefined : state.preferences.dirMode}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        className="md-body mx-auto"
        dangerouslySetInnerHTML={{ __html: doc.html }}
      />
    </div>
  );
}
