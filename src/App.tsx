import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { open as openDialog } from '@tauri-apps/plugin-dialog';

import { ContextMenu, type ContextMenuState } from './components/ContextMenu';
import { EmptyState } from './components/EmptyState';
import { FolderTree } from './components/FolderTree';
import { MarkdownView } from './components/MarkdownView';
import { ReaderControlCenter } from './components/ReaderControlCenter';
import { SearchBar } from './components/SearchBar';
import { StatusBar } from './components/StatusBar';
import { TableOfContents } from './components/TableOfContents';
import { UnifiedTitleBar } from './components/UnifiedTitleBar';
import {
  ExtensionProvider,
  ExtensionSlotView,
  useExtensionEvents,
  useExtensionHost,
  type DocumentSnapshot,
  type ExtensionConfig,
  type ReaderExtension,
  type ReaderHostActions,
} from './extensions';
import { useFileBridge } from './hooks/useFileBridge';
import { usePreferencePatch, usePreferences } from './hooks/usePreferences';
import { useSession } from './hooks/useSession';
import { translate } from './i18n/strings';
import { documentStore } from './lib/documentStore';
import { removeDraft, saveFile, writeDraft } from './session/ipc';
import {
  renderMarkdown,
  toggleNthTask,
  type RenderedDocument,
} from './lib/markdown';
import { FONT_STACKS } from './settings/preferences';
import { ReaderProvider, useReader } from './state/ReaderContext';

const EMPTY_DOC: RenderedDocument = {
  html: '',
  headings: [],
  taskCount: 0,
  wordCount: 0,
  readingMinutes: 0,
};

interface WorkspaceProps {
  updateDocument: (content: string) => void;
  saveDocument: (path?: string) => Promise<boolean>;
}

function Workspace({ updateDocument, saveDocument }: WorkspaceProps) {
  const { state, dispatch } = useReader();
  const { closePath, openPath, openWithDialog, reloadPath } = useFileBridge();
  const patch = usePreferencePatch();
  const emit = useExtensionEvents();
  const host = useExtensionHost();

  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [folderRoot, setFolderRoot] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [matchCount, setMatchCount] = useState(0);
  const [activeMatch, setActiveMatch] = useState(0);
  const [activeHeading, setActiveHeading] = useState('');
  const [editorMode, setEditorMode] = useState(false);
  const [pendingClose, setPendingClose] = useState('');
  const [closeSaveError, setCloseSaveError] = useState(false);

  const menuRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, number>());
  const previousPath = useRef('');
  const deferredQuery = useDeferredValue(query);

  useSession(positions);

  const preferences = state.preferences;
  const activeTab = state.tabs.find((tab) => tab.path === state.activePath) ?? null;

  // The host event is the only writer of this flag. Buttons, Escape and Ctrl+E
  // all go through `emit`, so the reader surface can never get stuck in edit
  // mode after the user asks to go back.
  useEffect(() => {
    return host.on('editor:mode', (payload) => setEditorMode(payload?.editMode ?? false));
  }, [host]);

  useEffect(() => {
    if (!activeTab && editorMode) emit('editor:mode', { editMode: false });
  }, [activeTab, editorMode, emit]);

  const requestCloseTab = useCallback(
    (path: string): void => {
      const tab = state.tabs.find((item) => item.path === path);
      if (tab?.dirty && !tab.error) {
        setPendingClose(path);
        setCloseSaveError(false);
        return;
      }
      closePath(path);
    },
    [closePath, state.tabs],
  );

  const saveAndClose = useCallback(async (): Promise<void> => {
    if (!pendingClose) return;
    const ok = await saveDocument(pendingClose);
    if (!ok) {
      setCloseSaveError(true);
      return;
    }
    closePath(pendingClose);
    setPendingClose('');
    setCloseSaveError(false);
  }, [closePath, pendingClose, saveDocument]);

  const discardAndClose = useCallback((): void => {
    if (!pendingClose) return;
    closePath(pendingClose);
    setPendingClose('');
    setCloseSaveError(false);
  }, [closePath, pendingClose]);

  useEffect(() => {
    if (!pendingClose) return;
    // Capture phase: the confirmation owns Escape while it is visible.
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setPendingClose('');
        setCloseSaveError(false);
        return;
      }
      // No global shortcut may act on a different tab while this modal is up.
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && ['e', 's', 'o', 'f', 'b', 'tab'].includes(key)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [pendingClose]);

  // Only the active document is ever rendered; the other tabs stay as raw text
  // in the bounded store, so ten open tabs still mean one DOM tree.
  const content = activeTab ? documentStore.get(activeTab.path) : '';
  const doc = useMemo(
    () =>
      editorMode
        ? EMPTY_DOC
        : renderMarkdown(content, {
            dirMode: preferences.dirMode,
            copyLabel: translate(preferences.language, 'copy'),
          }),
    [content, editorMode, preferences.dirMode, preferences.language],
  );

  const readerStyle = useMemo(
    () =>
      ({
        '--reader-font-size': `${preferences.fontSize}px`,
        '--reader-line-height': String(preferences.lineHeight),
        '--reader-column': `${preferences.columnWidth}ch`,
        '--reader-arabic-font': FONT_STACKS.arabic[preferences.arabicFont],
        '--reader-latin-font': FONT_STACKS.latin[preferences.latinFont],
      }) as CSSProperties,
    [
      preferences.fontSize,
      preferences.lineHeight,
      preferences.columnWidth,
      preferences.arabicFont,
      preferences.latinFont,
    ],
  );

  const closeMenu = useCallback(() => setMenu(null), []);
  const handleMatchCount = useCallback((count: number) => {
    setMatchCount(count);
    setActiveMatch((previous) => (count === 0 ? 0 : Math.min(previous, count - 1)));
  }, []);

  const stepMatch = useCallback(
    (delta: number) => {
      if (matchCount === 0) return;
      setActiveMatch((previous) => (previous + delta + matchCount) % matchCount);
    },
    [matchCount],
  );

  const closeSearch = useCallback(() => {
    setSearchOpen(false);
    setQuery('');
    setMatchCount(0);
    setActiveMatch(0);
  }, []);

  const jumpToHeading = useCallback((id: string) => {
    const root = scrollRef.current;
    const heading = document.getElementById(id);
    if (!root || !heading) return;
    const top =
      heading.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop - 24;
    root.scrollTo({ top, behavior: 'smooth' });
    setActiveHeading(id);
  }, []);

  const handleTaskToggle = useCallback(
    (index: number) => {
      if (!activeTab) return;
      updateDocument(toggleNthTask(documentStore.get(activeTab.path), index));
    },
    [activeTab, updateDocument],
  );

  const pickFolder = useCallback(async () => {
    try {
      const selected = await openDialog({ directory: true, multiple: false });
      if (typeof selected === 'string' && selected) {
        setFolderRoot(selected);
        patch({ folderSidebar: true });
      }
    } catch {
      // User cancelled.
    }
  }, [patch]);

  const toggleFolder = useCallback(() => {
    patch({ folderSidebar: !preferences.folderSidebar });
  }, [patch, preferences.folderSidebar]);

  // Theme is applied in addition to the root data-theme attribute so the
  // persisted value is visible before React's first commit.
  useEffect(() => {
    document.documentElement.dataset.theme = preferences.theme;
  }, [preferences.theme]);

  useEffect(() => {
    if (!activeTab) {
      previousPath.current = '';
      return;
    }
    const event = previousPath.current === activeTab.path ? 'document:change' : 'document:open';
    previousPath.current = activeTab.path;
    emit(event);
  }, [activeTab?.path, activeTab?.revision, emit]);

  useEffect(() => {
    emit('settings:change');
  }, [preferences, emit]);

  useEffect(() => {
    const onContextMenu = (event: MouseEvent): void => {
      event.preventDefault();
      setMenu({ x: event.clientX, y: event.clientY });
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return;
      const modifier = event.ctrlKey || event.metaKey;
      if (!modifier) return;
      const key = event.key.toLowerCase();

      if (key === 'o') {
        event.preventDefault();
        void openWithDialog();
      } else if (key === 'f') {
        event.preventDefault();
        setSearchOpen(true);
      } else if (key === 'b') {
        event.preventDefault();
        toggleFolder();
      } else if (key === 'tab' && event.ctrlKey && !event.altKey) {
        event.preventDefault();
        dispatch({ type: 'cycle', delta: event.shiftKey ? -1 : 1 });
      }
      // Ctrl+E and Ctrl+S belong to the optional Quick-Edit plugin alone.
    };

    window.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [dispatch, openWithDialog, toggleFolder]);

  const copySelection = useCallback((): void => {
    const selected = window.getSelection()?.toString() ?? '';
    const text = selected || content;
    if (!text) return;

    const fallback = (): void => {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.append(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    };

    if (navigator.clipboard) {
      void navigator.clipboard.writeText(text).catch(fallback);
    } else {
      fallback();
    }
  }, [content]);

  const selectAll = useCallback((): void => {
    const root = document.querySelector<HTMLElement>('.md-body, .editor-textarea');
    const selection = window.getSelection();
    if (!root || !selection) return;

    if (root instanceof HTMLTextAreaElement) {
      root.focus();
      root.select();
      return;
    }

    const range = document.createRange();
    range.selectNodeContents(root);
    selection.removeAllRanges();
    selection.addRange(range);
  }, []);

  const reloadActive = useCallback((): void => {
    if (activeTab) void reloadPath(activeTab.path);
  }, [activeTab, reloadPath]);

  return (
    <div
      data-theme={preferences.theme}
      dir={preferences.language === 'ar' ? 'rtl' : 'ltr'}
      style={readerStyle}
      className="flex h-full w-full flex-col overflow-hidden bg-paper text-ink"
    >
      <UnifiedTitleBar
        onOpenFile={() => void openWithDialog()}
        onCloseTab={requestCloseTab}
        onOpenSettings={() => setSettingsOpen(true)}
        folderVisible={preferences.folderSidebar}
        onToggleFolder={toggleFolder}
      />

      <div className="flex min-h-0 flex-1">
        {preferences.folderSidebar ? (
          <FolderTree
            root={folderRoot}
            activePath={state.activePath}
            onOpenFile={(path) => void openPath(path)}
            onOpenFolder={() => void pickFolder()}
            onClose={() => patch({ folderSidebar: false })}
          />
        ) : null}

        {preferences.showToc && !editorMode ? (
          <TableOfContents
            headings={doc.headings}
            activeId={activeHeading}
            onSelect={jumpToHeading}
          />
        ) : null}

        <main className="relative flex min-w-0 flex-1 flex-col">
          {searchOpen && !editorMode ? (
            <SearchBar
              query={query}
              onQueryChange={setQuery}
              count={matchCount}
              index={activeMatch}
              onPrevious={() => stepMatch(-1)}
              onNext={() => stepMatch(1)}
              onClose={closeSearch}
            />
          ) : null}

          {editorMode && preferences.quickEditEnabled ? (
            <div className="document-extension">
              <ExtensionSlotView slot="reader" />
            </div>
          ) : activeTab ? (
            <MarkdownView
              tab={activeTab}
              doc={doc}
              scrollRef={scrollRef}
              positions={positions}
              query={deferredQuery}
              activeMatch={activeMatch}
              onMatchCount={handleMatchCount}
              onActiveHeading={setActiveHeading}
              onTaskToggle={handleTaskToggle}
            />
          ) : (
            <EmptyState onOpenFile={() => void openWithDialog()} />
          )}
        </main>
      </div>

      <StatusBar tab={activeTab} doc={doc} />

      <ReaderControlCenter
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onOpenFolder={() => void pickFolder()}
      />

      <ContextMenu
        menu={menu}
        menuRef={menuRef}
        onClose={closeMenu}
        onCopy={copySelection}
        onSelectAll={selectAll}
        onReload={reloadActive}
      />

      {pendingClose ? (
        <div
          className="confirm-backdrop"
          data-tauri-drag-region="false"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setPendingClose('');
              setCloseSaveError(false);
            }
          }}
        >
          <div className="confirm-card" role="dialog" aria-modal="true" data-tauri-drag-region="false">
            <p className="confirm-title">{translate(preferences.language, 'unsaved')}</p>
            <p className="confirm-body">{translate(preferences.language, 'confirmCloseTab')}</p>
            <p className="confirm-path" dir="auto" title={pendingClose}>{pendingClose}</p>
            {closeSaveError ? (
              <p className="confirm-error">{translate(preferences.language, 'saveFailed')}</p>
            ) : null}
            <div className="confirm-actions">
              <button
                type="button"
                className="confirm-button"
                onClick={() => {
                  setPendingClose('');
                  setCloseSaveError(false);
                }}
              >
                {translate(preferences.language, 'cancel')}
              </button>
              <button type="button" className="confirm-button primary" onClick={() => void saveAndClose()}>
                {translate(preferences.language, 'saveAndClose')}
              </button>
              <button type="button" className="confirm-button danger" onClick={discardAndClose}>
                {translate(preferences.language, 'discardChanges')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Reader() {
  const { state, dispatch } = useReader();
  usePreferences();

  const stateRef = useRef(state);
  stateRef.current = state;

  const [quickEdit, setQuickEdit] = useState<ReaderExtension | null>(null);

  const currentTab = useCallback(() => {
    const current = stateRef.current;
    return current.tabs.find((item) => item.path === current.activePath) ?? null;
  }, []);

  const updateDocument = useCallback(
    (content: string): void => {
      const tab = currentTab();
      if (!tab || tab.error) return;
      documentStore.set(tab.path, content);
      void writeDraft(tab.path, content);
      dispatch({ type: 'content', path: tab.path, modifiedAt: tab.modifiedAt, dirty: true });
    },
    [currentTab, dispatch],
  );

  const saveDocument = useCallback(
    async (path?: string): Promise<boolean> => {
      const current = stateRef.current;
      const tab = path
        ? (current.tabs.find((item) => item.path === path) ?? null)
        : currentTab();
      if (!tab || tab.error) return false;
      const content = documentStore.peek(tab.path);
      if (content === undefined) return false;
      try {
        const modifiedAt = await saveFile(tab.path, content);
        await removeDraft(tab.path);
        dispatch({ type: 'saved', path: tab.path, modifiedAt });
        return true;
      } catch {
        // The draft stays on disk; the editor shows an explicit failure message.
        return false;
      }
    },
    [currentTab, dispatch],
  );

  const snapshot = useCallback((): DocumentSnapshot | null => {
    const tab = currentTab();
    if (!tab) return null;
    return {
      path: tab.path,
      title: tab.title,
      content: documentStore.get(tab.path),
      revision: tab.revision,
      dirty: tab.dirty,
    };
  }, [currentTab]);

  const actions = useMemo<ReaderHostActions>(
    () => ({ updateDocument, saveDocument }),
    [updateDocument, saveDocument],
  );

  const config = useMemo<ExtensionConfig>(
    () => ({
      language: state.preferences.language,
      autoSaveDelayMs: state.preferences.quickEditAutoSave ? 2000 : 0,
    }),
    [state.preferences.language, state.preferences.quickEditAutoSave],
  );

  const extensions = useMemo(
    () => (quickEdit ? [quickEdit] : []),
    [quickEdit],
  );

  // Importing this module (and the even lazier editor chunk below) happens
  // only while the toggle is on. Disabling it drops the panels immediately.
  useEffect(() => {
    if (!state.preferences.quickEditEnabled) {
      setQuickEdit(null);
      return;
    }
    let alive = true;
    void import('./plugins/quickEdit').then((module) => {
      if (alive) setQuickEdit(module.quickEditExtension);
    });
    return () => {
      alive = false;
    };
  }, [state.preferences.quickEditEnabled]);

  return (
    <ExtensionProvider
      snapshot={snapshot}
      actions={actions}
      config={config}
      extensions={extensions}
    >
      <Workspace updateDocument={updateDocument} saveDocument={saveDocument} />
    </ExtensionProvider>
  );
}

export default function App() {
  return (
    <ReaderProvider>
      <Reader />
    </ReaderProvider>
  );
}
