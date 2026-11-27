import { useEffect, useRef } from 'react';
import { translate } from '../i18n/strings';
import { useReader } from '../state/ReaderContext';

interface Props {
  query: string;
  onQueryChange: (value: string) => void;
  count: number;
  index: number;
  onPrevious: () => void;
  onNext: () => void;
  onClose: () => void;
}

/** Three identical icon controls; extracting them keeps the toolbar readable. */
function SearchAction({
  label,
  symbol,
  onClick,
}: {
  label: string;
  symbol: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="rounded px-1.5 py-0.5 text-muted hover:bg-line/60 hover:text-ink"
    >
      {symbol}
    </button>
  );
}

export function SearchBar({
  query,
  onQueryChange,
  count,
  index,
  onPrevious,
  onNext,
  onClose,
}: Props) {
  const { state } = useReader();
  const inputRef = useRef<HTMLInputElement>(null);
  const t = translate(state.preferences.language, 'search');

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const summary =
    query.length === 0
      ? ''
      : count === 0
        ? translate(state.preferences.language, 'noResults')
        : `${index + 1} / ${count} ${translate(state.preferences.language, 'results')}`;

  return (
    <div dir={state.preferences.language === 'ar' ? 'rtl' : 'ltr'} className="search-bar flex items-center gap-1 px-2 py-1.5">
      <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.4" className="shrink-0 text-muted" aria-hidden="true">
        <circle cx="7" cy="7" r="4.2" />
        <path d="m10.2 10.2 3.3 3.3" />
      </svg>
      <input
        ref={inputRef}
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
          if (event.key === 'Enter') {
            event.preventDefault();
            if (event.shiftKey) onPrevious();
            else onNext();
          }
        }}
        placeholder={t}
        aria-label={t}
        className="min-w-0 flex-1 bg-transparent text-xs text-ink outline-none placeholder:text-muted/70"
      />
      <span className="min-w-[64px] shrink-0 text-center text-[10px] tabular-nums text-muted">{summary}</span>
      <SearchAction label="Previous" symbol="↑" onClick={onPrevious} />
      <SearchAction label="Next" symbol="↓" onClick={onNext} />
      <SearchAction label="Close" symbol="×" onClick={onClose} />
    </div>
  );
}
