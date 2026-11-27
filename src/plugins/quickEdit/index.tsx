import { lazy, Suspense } from 'react';

import { defineExtension, useExtensionConfig, type ReaderExtension } from '../../extensions';
import { translate, type TranslationKey } from '../../i18n/strings';
import { QuickEditButton } from './QuickEditButton';
import { applyEditMode, getEditMode, resetModes, setActivePath } from './store';

// The editor chunk is fetched only when the reader slot actually renders it —
// i.e. after the user enters edit mode. With the plugin disabled, none of this
// module (let alone the editor) is imported at startup.
const QuickEditor = lazy(() =>
  import('./QuickEditor').then((module) => ({ default: module.QuickEditor })),
);

function QuickEditSettings() {
  const config = useExtensionConfig();
  const t = (key: TranslationKey) => translate(config.language, key);
  return (
    <p className="control-note">
      {t('quickEditDescription')} <kbd>Ctrl+E</kbd> · <kbd>Ctrl+S</kbd>
    </p>
  );
}

export const quickEditExtension: ReaderExtension = defineExtension({
  id: 'quick-edit',
  title: 'Quick-Edit Mode',

  activate(host) {
    // The host event is the single source of truth: the core decides whether
    // the reader or the editor surface is mounted. The store only mirrors it.
    resetModes();
    host.emit('editor:mode', { editMode: false });

    const offTitlebar = host.registerPanel('titlebar', 'quick-edit.toggle', <QuickEditButton />);
    const offReader = host.registerPanel(
      'reader',
      'quick-edit.surface',
      <Suspense fallback={<div className="editor-loading">…</div>}>
        <QuickEditor />
      </Suspense>,
    );
    const offSettings = host.registerPanel('settings', 'quick-edit.about', <QuickEditSettings />);

    const offMode = host.on('editor:mode', (payload) => {
      applyEditMode(payload?.editMode ?? false);
    });

    // Each tab remembers its own mode; a tab switch re-publishes that mode to
    // the host so the active surface always matches the active document.
    const offOpen = host.on('document:open', () => {
      setActivePath(host.getSnapshot()?.path ?? '');
      host.emit('editor:mode', { editMode: getEditMode() });
    });

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return;
      const modifier = event.ctrlKey || event.metaKey;
      if (!modifier || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'e') return;
      event.preventDefault();
      event.stopPropagation();
      if (!getEditMode() && !host.getSnapshot()) return;
      host.emit('editor:mode', { editMode: !getEditMode() });
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      offTitlebar();
      offReader();
      offSettings();
      offMode();
      offOpen();
      window.removeEventListener('keydown', onKeyDown);
      resetModes();
      // Force the core back to the reader even if this plugin is being
      // toggled off while the editor is open.
      host.emit('editor:mode', { editMode: false });
    };
  },
});
