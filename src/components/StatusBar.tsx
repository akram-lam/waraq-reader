import { ExtensionSlotView } from '../extensions';
import { translate } from '../i18n/strings';
import { useReader } from '../state/ReaderContext';
import type { RenderedDocument } from '../lib/markdown';
import type { Tab } from '../state/types';

interface Props {
  tab: Tab | null;
  doc: RenderedDocument;
}

export function StatusBar({ tab, doc }: Props) {
  const { state } = useReader();

  return (
    <footer
      dir={state.preferences.language === 'ar' ? 'rtl' : 'ltr'}
      className="status-bar flex shrink-0 items-center gap-3 px-3"
    >
      <span className="shrink-0 tabular-nums">
        {doc.wordCount.toLocaleString()} {translate(state.preferences.language, 'words')}
      </span>
      <span className="shrink-0 tabular-nums">
        {doc.readingMinutes} {translate(state.preferences.language, 'minRead')}
      </span>
      <ExtensionSlotView slot="statusbar" />
      {tab ? (
        <>
          {tab.dirty ? (
            <span className="status-dirty shrink-0">
              ● {translate(state.preferences.language, 'unsaved')}
            </span>
          ) : null}
          <span className="ms-auto min-w-0 truncate" title={tab.path}>
            {tab.path}
          </span>
        </>
      ) : (
        <span className="ms-auto" />
      )}
    </footer>
  );
}
