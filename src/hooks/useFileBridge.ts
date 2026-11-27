import { useCallback, useEffect, useRef } from 'react';
import { open as openDialog } from '@tauri-apps/plugin-dialog';

import { errorMessage, normalizePath } from '../lib/guards';
import { documentStore } from '../lib/documentStore';
import {
  onFileChanged,
  onFileOpened,
  readFile,
  takePendingFiles,
  unwatchFile,
  watchFile,
} from '../lib/ipc';
import { sessionReady, removeDraft } from '../session/ipc';
import { useReader } from '../state/ReaderContext';
import { makeTab } from '../state/tab';

export function useFileBridge() {
  const { state, dispatch } = useReader();
  const stateRef = useRef(state);
  stateRef.current = state;

  const opening = useRef(new Set<string>());

  const openPath = useCallback(
    async (rawPath: string): Promise<void> => {
      const path = normalizePath(rawPath);
      if (!path || opening.current.has(path)) return;
      opening.current.add(path);

      try {
        // Session restore wins: a reopened dirty tab keeps its draft instead of
        // being replaced by the older file on disk.
        await sessionReady;
        if (stateRef.current.tabs.some((tab) => tab.path === path)) {
          dispatch({ type: 'activate', path });
          return;
        }
        const file = await readFile(path);
        documentStore.set(file.path, file.content);
        dispatch({ type: 'open', tab: makeTab(file.path, file.modifiedAt) });
        void watchFile(file.path);
      } catch (error) {
        documentStore.delete(path);
        dispatch({ type: 'open', tab: makeTab(path, 0, errorMessage(error)) });
      } finally {
        opening.current.delete(path);
      }
    },
    [dispatch],
  );

  const reloadPath = useCallback(
    async (path: string): Promise<void> => {
      const target = normalizePath(path);
      if (!target) return;
      try {
        const file = await readFile(target);
        documentStore.set(file.path, file.content);
        dispatch({ type: 'content', path: file.path, modifiedAt: file.modifiedAt });
        void watchFile(file.path);
      } catch (error) {
        dispatch({ type: 'error', path: target, error: errorMessage(error) });
      }
    },
    [dispatch],
  );

  const closePath = useCallback(
    (path: string): void => {
      documentStore.delete(path);
      dispatch({ type: 'close', path });
      void unwatchFile(path);
      void removeDraft(path);
    },
    [dispatch],
  );

  const openWithDialog = useCallback(async (): Promise<void> => {
    try {
      const selected = await openDialog({
        multiple: true,
        directory: false,
        filters: [{ name: 'Markdown', extensions: ['md', 'markdown', 'mdown', 'mkd'] }],
      });
      const paths = Array.isArray(selected)
        ? selected
        : typeof selected === 'string'
          ? [selected]
          : [];
      paths.forEach((path) => void openPath(path));
    } catch {
      // User cancelled: no state change.
    }
  }, [openPath]);

  useEffect(() => {
    let alive = true;
    const unlisteners: Array<() => void> = [];

    void (async () => {
      unlisteners.push(await onFileOpened((path) => {
        if (alive) void openPath(path);
      }));
      unlisteners.push(await onFileChanged((payload) => {
        if (!alive) return;
        // Never reload over unsaved edits from a crash-recovered draft.
        if (stateRef.current.tabs.some((tab) => tab.path === payload.path && tab.dirty)) return;
        documentStore.set(payload.path, payload.content);
        dispatch({ type: 'content', path: payload.path, modifiedAt: payload.modifiedAt });
      }));

      await sessionReady;
      const pending = await takePendingFiles();
      if (alive) pending.forEach((path) => void openPath(path));
    })();

    return () => {
      alive = false;
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, [openPath, dispatch]);

  return { openPath, reloadPath, closePath, openWithDialog };
}
