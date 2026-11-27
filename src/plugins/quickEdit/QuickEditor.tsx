import { useCallback, useEffect, useRef, useState } from 'react';

import { useExtensionConfig, useExtensionHost } from '../../extensions';
import { translate, type TranslationKey } from '../../i18n/strings';

/**
 * Loaded only after the user enters edit mode. It speaks exclusively to the
 * host API; it never imports a reader component or the document store.
 */
export function QuickEditor() {
  const host = useExtensionHost();
  const config = useExtensionConfig();
  const initial = host.getSnapshot();

  const [path, setPath] = useState(initial?.path ?? '');
  const [title, setTitle] = useState(initial?.title ?? '');
  const [value, setValue] = useState(initial?.content ?? '');
  const [dirty, setDirty] = useState(initial?.dirty ?? false);
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);

  const saveTimer = useRef<number | undefined>(undefined);
  const savingRef = useRef(false);

  const t = (key: TranslationKey) => translate(config.language, key);

  // Always leave through the host. Mutating a plugin-local flag used to leave
  // the core's `editorMode` at true, which kept this surface mounted forever.
  const toReadMode = useCallback((): void => {
    host.emit('editor:mode', { editMode: false });
  }, [host]);

  const sync = useCallback(() => {
    // A pending autosave belongs to the document the user just left.
    window.clearTimeout(saveTimer.current);
    const doc = host.getSnapshot();
    setPath(doc?.path ?? '');
    setTitle(doc?.title ?? '');
    setValue(doc?.content ?? '');
    setDirty(doc?.dirty ?? false);
    setStatus('');
  }, [host]);

  useEffect(() => {
    // Only tab switches need a resync. `document:change` also fires for our own
    // keystrokes, which would needlessly reset the caret and status message.
    const offOpen = host.on('document:open', sync);
    return () => {
      offOpen();
      window.clearTimeout(saveTimer.current);
    };
  }, [host, sync]);

  const save = useCallback(async () => {
    window.clearTimeout(saveTimer.current);
    if (savingRef.current) return;
    const doc = host.getSnapshot();
    if (!doc) return;

    savingRef.current = true;
    setSaving(true);
    const ok = await host.saveDocument();
    if (ok) {
      setDirty(false);
      setStatus(t('savedToDisk'));
    } else {
      setStatus(t('saveFailed'));
    }
    savingRef.current = false;
    setSaving(false);
  }, [host, t]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      // A modal (e.g. unsaved-tab confirmation) already claimed this key.
      if (event.defaultPrevented) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        event.stopPropagation();
        void save();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        toReadMode();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [save, toReadMode]);

  const onChange = (next: string): void => {
    setValue(next);
    setDirty(true);
    setStatus(t('unsavedDraft'));
    // This writes both the bounded store and a crash-safe draft, so switching
    // back to reading renders the newest text even before a disk save.
    host.updateDocument(next);

    window.clearTimeout(saveTimer.current);
    if (config.autoSaveDelayMs > 0) {
      saveTimer.current = window.setTimeout(() => void save(), config.autoSaveDelayMs);
    }
  };

  if (!path) {
    return (
      <div className="editor-surface editor-empty">
        <p>{t('noDocument')}</p>
        <button type="button" className="editor-button" onClick={toReadMode}>
          {t('readMode')}
        </button>
      </div>
    );
  }

  return (
    <div className="editor-surface">
      <header className="editor-header">
        <span className="editor-badge">{t('editMode')}</span>
        <span className="editor-title" dir="auto" title={path}>
          {title}{dirty ? <span className="editor-dirty"> •</span> : null}
        </span>
        <div className="editor-actions">
          <button type="button" className="editor-button subtle" onClick={toReadMode}>
            {t('readMode')}
          </button>
          <button type="button" className="editor-button primary" disabled={saving} onClick={() => void save()}>
            {saving ? t('saving') : t('saveNow')}
          </button>
        </div>
      </header>

      <textarea
        className="editor-textarea"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        dir="auto"
        spellCheck={false}
        aria-label={t('editMode')}
        autoFocus
      />

      <footer className="editor-footer">
        <span>{status || t('editorHint')}</span>
        <span className="editor-shortcut">{t('saveShortcut')}</span>
      </footer>
    </div>
  );
}
