import { useCallback, useEffect, useState, type MouseEvent } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';

import { ExtensionSlotView } from '../extensions';
import { translate, type TranslationKey } from '../i18n/strings';
import { closeWindowSafely } from '../session/ipc';
import { useReader } from '../state/ReaderContext';

interface Props {
  onOpenFile: () => void;
  onCloseTab: (path: string) => void;
  onOpenSettings: () => void;
  folderVisible: boolean;
  onToggleFolder: () => void;
}

const iconProps = {
  viewBox: '0 0 10 10',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.3,
  strokeLinecap: 'round' as const,
  'aria-hidden': true,
};

/** Every clickable child opts out of Tauri's native drag handling explicitly. */
const NO_DRAG_CLASS = 'pointer-events-auto relative z-50';

export function UnifiedTitleBar({
  onOpenFile,
  onCloseTab,
  onOpenSettings,
  folderVisible,
  onToggleFolder,
}: Props) {
  const { state, dispatch } = useReader();
  const [maximized, setMaximized] = useState(false);
  const t = (key: TranslationKey) => translate(state.preferences.language, key);

  useEffect(() => {
    let alive = true;
    const win = getCurrentWindow();
    void win.isMaximized().then((value) => {
      if (alive) setMaximized(value);
    });
    return () => {
      alive = false;
    };
  }, []);

  const toggleMaximize = useCallback(() => {
    const win = getCurrentWindow();
    void win.toggleMaximize().then(() => win.isMaximized()).then(setMaximized);
  }, []);

  const onTabAuxClick = useCallback(
    (event: MouseEvent<HTMLDivElement>, path: string): void => {
      if (event.button !== 1) return; // middle click closes a tab
      event.preventDefault();
      onCloseTab(path);
    },
    [onCloseTab],
  );

  return (
    // The window controls must never be reversed by the app's RTL direction.
    <header
      dir="ltr"
      style={{ direction: 'ltr' }}
      className="titlebar relative z-40 flex h-[38px] shrink-0 items-center overflow-hidden border-b border-line bg-surface/95"
    >
      {/* LTR-locked controls: Close (far left) → Maximize → Minimize (inward). */}
      <div
        dir="ltr"
        style={{ direction: 'ltr' }}
        data-tauri-drag-region="false"
        className="window-controls absolute left-0 top-0 z-50 flex h-full shrink-0 items-center gap-0.5 px-1.5"
      >
        <button
          type="button"
          data-tauri-drag-region="false"
          className={`win-button danger ${NO_DRAG_CLASS}`}
          title={t('closeWindow')}
          aria-label={t('closeWindow')}
          onClick={(event) => {
            event.stopPropagation();
            void closeWindowSafely();
          }}
        >
          <svg {...iconProps}><path d="m2.2 2.2 5.6 5.6M7.8 2.2 2.2 7.8" /></svg>
        </button>
        <button
          type="button"
          data-tauri-drag-region="false"
          className={`win-button ${NO_DRAG_CLASS}`}
          title={maximized ? t('restore') : t('maximize')}
          aria-label={maximized ? t('restore') : t('maximize')}
          onClick={(event) => {
            event.stopPropagation();
            toggleMaximize();
          }}
        >
          {maximized ? (
            <svg {...iconProps}>
              <rect x="3" y="1" width="6" height="6" rx="0.8" />
              <path d="M1 3v5.2c0 .4.4.8.8.8H7" />
            </svg>
          ) : (
            <svg {...iconProps}><rect x="1.5" y="1.5" width="7" height="7" rx="0.8" /></svg>
          )}
        </button>
        <button
          type="button"
          data-tauri-drag-region="false"
          className={`win-button ${NO_DRAG_CLASS}`}
          title={t('minimize')}
          aria-label={t('minimize')}
          onClick={(event) => {
            event.stopPropagation();
            void getCurrentWindow().minimize();
          }}
        >
          <svg {...iconProps}><path d="M2 5h6" /></svg>
        </button>
      </div>

      <div className="relative z-10 flex h-full w-full items-stretch ps-[112px]">
        <div
          data-tauri-drag-region="false"
          className="tab-strip flex h-full min-w-0 max-w-[72%] items-stretch gap-1 overflow-x-auto px-2"
        >
          {state.tabs.map((tab) => {
            const active = tab.path === state.activePath;
            return (
              <div
                key={tab.path}
                data-tauri-drag-region="false"
                onAuxClick={(event) => onTabAuxClick(event, tab.path)}
                onMouseDown={(event) => {
                  // Suppress the browser's middle-click autoscroll affordance.
                  if (event.button === 1) event.preventDefault();
                }}
                className={`group relative z-50 flex h-full shrink-0 items-center gap-1 rounded-t-md border-b-2 px-2.5 text-[11px] transition ${
                  active
                    ? 'border-accent text-ink'
                    : 'border-transparent text-muted hover:bg-line/40 hover:text-ink'
                }`}
              >
                <button
                  type="button"
                  data-tauri-drag-region="false"
                  dir="auto"
                  onClick={() => dispatch({ type: 'activate', path: tab.path })}
                  title={tab.path}
                  className="pointer-events-auto relative z-50 max-w-[170px] truncate"
                >
                  {tab.title}
                  {tab.dirty ? <span className="tab-dirty" title={t('unsaved')}>•</span> : null}
                </button>
                <button
                  type="button"
                  data-tauri-drag-region="false"
                  onClick={(event) => {
                    event.stopPropagation();
                    onCloseTab(tab.path);
                  }}
                  aria-label={`${t('close')} × ${tab.title}`}
                  className="pointer-events-auto relative z-50 rounded px-0.5 text-muted opacity-0 transition hover:bg-line hover:opacity-100 group-hover:opacity-70"
                >
                  ×
                </button>
              </div>
            );
          })}

          <button
            type="button"
            data-tauri-drag-region="false"
            onClick={onOpenFile}
            title={t('newTab')}
            aria-label={t('newTab')}
            className="pointer-events-auto relative z-50 my-auto flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted transition hover:bg-line/60 hover:text-ink"
          >
            +
          </button>
          <button
            type="button"
            data-tauri-drag-region="false"
            onClick={onOpenFile}
            className="pointer-events-auto relative z-50 my-auto shrink-0 rounded-md border border-line px-2 py-1 text-[10px] text-muted transition hover:border-accent/40 hover:text-ink"
          >
            {t('openFile')}
          </button>
        </div>

        {/* The only native drag region in the titlebar: empty space only. */}
        <div data-tauri-drag-region className="h-full min-w-[24px] flex-1" aria-hidden="true" />

        <div
          data-tauri-drag-region="false"
          className="flex h-full shrink-0 items-center gap-1 px-2"
        >
          <div data-tauri-drag-region="false" className="pointer-events-auto relative z-50 flex items-center gap-1">
            <ExtensionSlotView slot="titlebar" />
          </div>
          <button
            type="button"
            data-tauri-drag-region="false"
            onClick={onToggleFolder}
            title={t('folderToggle')}
            aria-label={t('folderToggle')}
            aria-pressed={folderVisible}
            className={`win-button pointer-events-auto relative z-50 ${folderVisible ? 'active' : ''}`}
          >
            <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
              <path d="M1.8 4.2h4.1l1.2 1.4h7.1v6.2H1.8z" />
            </svg>
          </button>
          <span
            data-tauri-drag-region="false"
            title={t('appName')}
            className="pointer-events-auto relative z-50 flex h-6 w-6 items-center justify-center rounded-md bg-ink text-[11px] font-semibold text-surface"
          >
            و
          </span>
          <button
            type="button"
            data-tauri-drag-region="false"
            onClick={onOpenSettings}
            title={t('preferences')}
            aria-label={t('preferences')}
            className="win-button pointer-events-auto relative z-50"
          >
            <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
              <circle cx="8" cy="8" r="2.3" />
              <path d="M8 1.6v1.7M8 12.7v1.7M1.6 8h1.7M12.7 8h1.7M3.5 3.5l1.2 1.2M11.3 11.3l1.2 1.2M12.5 3.5l-1.2 1.2M4.7 11.3l-1.2 1.2" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}
