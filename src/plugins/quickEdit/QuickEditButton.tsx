import { useSyncExternalStore } from 'react';

import { useExtensionConfig, useExtensionHost } from '../../extensions';
import { translate, type TranslationKey } from '../../i18n/strings';
import { getEditMode, subscribeEditMode } from './store';

/** Pencil button injected into the existing 38px titlebar — no core changes. */
export function QuickEditButton() {
  const host = useExtensionHost();
  const config = useExtensionConfig();
  const editing = useSyncExternalStore(subscribeEditMode, getEditMode);
  const t = (key: TranslationKey) => translate(config.language, key);

  const toggle = (): void => {
    if (!editing && !host.getSnapshot()) return;
    host.emit('editor:mode', { editMode: !editing });
  };

  return (
    <button
      type="button"
      data-tauri-drag-region="false"
      onClick={toggle}
      title={editing ? t('readMode') : t('toggleEdit')}
      aria-label={editing ? t('readMode') : t('toggleEdit')}
      aria-pressed={editing}
      className={`win-button quick-edit-toggle pointer-events-auto relative z-50 ${editing ? 'active' : ''}`}
    >
      <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M11.2 1.9l2.9 2.9-8 8L2 14l1.2-4.1z" />
        <path d="M9.8 3.3l2.9 2.9" />
      </svg>
    </button>
  );
}
