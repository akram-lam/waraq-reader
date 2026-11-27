import { translate, type TranslationKey } from '../i18n/strings';
import { useReader } from '../state/ReaderContext';

interface Props {
  onOpenFile: () => void;
}

export function EmptyState({ onOpenFile }: Props) {
  const { state } = useReader();
  const t = (key: TranslationKey) => translate(state.preferences.language, key);

  return (
    <div dir={state.preferences.language === 'ar' ? 'rtl' : 'ltr'} className="flex flex-1 items-center justify-center p-8">
      <div className="max-w-md text-center">
        <svg
          className="mx-auto h-12 w-12 text-line"
          viewBox="0 0 48 48"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          aria-hidden="true"
        >
          <rect x="9" y="6" width="30" height="36" rx="4" />
          <path d="M16 17h16M16 24h16M16 31h10" strokeLinecap="round" />
        </svg>
        <h2 className="mt-6 text-base font-semibold">{t('emptyTitle')}</h2>
        <p className="mt-2 text-sm leading-7 text-muted">{t('emptyBody')}</p>
        <button
          type="button"
          onClick={onOpenFile}
          className="mt-6 rounded-lg border border-line bg-surface px-4 py-2 text-sm transition hover:border-ink/30"
        >
          {t('openFile')}
        </button>
        <p className="mt-5 text-[11px] text-muted/70">{t('emptyHint')}</p>
      </div>
    </div>
  );
}
