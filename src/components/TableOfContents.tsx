import { useState } from 'react';
import { translate } from '../i18n/strings';
import { useReader } from '../state/ReaderContext';
import type { TocEntry } from '../lib/markdown';

interface Props {
  headings: TocEntry[];
  activeId: string;
  onSelect: (id: string) => void;
}

export function TableOfContents({ headings, activeId, onSelect }: Props) {
  const { state } = useReader();
  const [collapsed, setCollapsed] = useState(false);
  const label = translate(state.preferences.language, 'contents');

  if (collapsed) {
    return (
      <aside
        dir={state.preferences.language === 'ar' ? 'rtl' : 'ltr'}
        className="toc-rail collapsed flex shrink-0 flex-col items-center pt-2"
      >
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          title={label}
          aria-label={label}
          className="rounded-md p-1.5 text-muted transition hover:bg-line/60 hover:text-ink"
        >
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
            <path d="M2 3.5h12M2 8h12M2 12.5h8" />
          </svg>
        </button>
      </aside>
    );
  }

  return (
    <aside
      dir={state.preferences.language === 'ar' ? 'rtl' : 'ltr'}
      className="toc-rail flex shrink-0 flex-col overflow-hidden"
    >
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-line px-3">
        <span className="text-[11px] font-medium text-muted">{label}</span>
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          aria-label={label}
          className="rounded p-1 text-muted transition hover:bg-line/60 hover:text-ink"
        >
          «
        </button>
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto px-1.5 py-2">
        {headings.length === 0 ? (
          <p className="px-2 py-3 text-[11px] leading-5 text-muted/60">
            {state.preferences.language === 'ar' ? 'لا توجد عناوين' : 'No headings yet'}
          </p>
        ) : (
          headings.map((heading) => (
            <button
              key={heading.id}
              type="button"
              dir="auto"
              onClick={() => onSelect(heading.id)}
              className={`toc-link ${heading.id === activeId ? 'active' : ''}`}
              style={{ paddingInlineStart: `${8 + (heading.level - 1) * 10}px` }}
              title={heading.text}
            >
              {heading.text}
            </button>
          ))
        )}
      </nav>
    </aside>
  );
}
