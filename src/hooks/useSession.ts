import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';

import { errorMessage, normalizePath } from '../lib/guards';
import { documentStore } from '../lib/documentStore';
import { readFile, watchFile } from '../lib/ipc';
import {
  closeWindowSafely,
  loadSession,
  markSessionReady,
  readDraft,
  registerSessionFlusher,
  saveSession,
  writeDraft,
} from '../session/ipc';
import { useReader } from '../state/ReaderContext';
import { makeTab } from '../state/tab';
import type { Tab } from '../state/types';

interface HydratedTab {
  tab: Tab;
  scroll: number;
}

interface HydratedSession {
  tabs: HydratedTab[];
  activePath: string;
}

// StrictMode mounts effects twice in development. The expensive IPC/file work
// happens exactly once; each live mount still applies the result to its own
// refs and dispatch. The document store is module-level, so it survives both.
let hydration: Promise<HydratedSession> | null = null;
let closeHookInstalled = false;
const SAVE_INTERVAL_MS = 5000;

function hydrateOnce(): Promise<HydratedSession> {
  if (!hydration) {
    hydration = (async (): Promise<HydratedSession> => {
      const session = await loadSession();
      const tabs: HydratedTab[] = [];

      for (const item of session.tabs) {
        const path = normalizePath(item.path);
        if (!path || tabs.some(({ tab }) => tab.path === path)) continue;

        // A draft always wins over the file on disk: it is the newest text.
        const draft = item.dirty ? await readDraft(path) : null;
        let content = draft;
        let modifiedAt = 0;
        let error = '';

        if (content === null) {
          try {
            const file = await readFile(path);
            content = file.content;
            modifiedAt = file.modifiedAt;
          } catch (cause) {
            error = errorMessage(cause);
          }
        }

        if (content !== null) documentStore.set(path, content);
        tabs.push({
          tab: makeTab(path, modifiedAt, error, draft !== null),
          scroll: Math.max(0, item.scroll),
        });
      }

      return { tabs, activePath: session.activePath };
    })();
  }
  return hydration;
}

/**
 * Restores tabs, scroll offsets and crash-safe drafts, then keeps session.json
 * and the draft folder in sync. `positions` is owned by the reader view but
 * deliberately kept outside React state.
 */
export function useSession(positions: MutableRefObject<Map<string, number>>): void {
  const { state, dispatch } = useReader();
  const stateRef = useRef(state);
  stateRef.current = state;

  const lastDraft = useRef(new Map<string, string>());
  const [ready, setReady] = useState(false);

  const persist = useCallback(async (): Promise<void> => {
    const current = stateRef.current;

    for (const tab of current.tabs) {
      if (tab.dirty && !tab.error) {
        // An LRU-evicted dirty tab must never be persisted as an empty draft.
        const content = documentStore.peek(tab.path);
        if (content === undefined) continue;
        if (lastDraft.current.get(tab.path) !== content) {
          await writeDraft(tab.path, content);
          lastDraft.current.set(tab.path, content);
        }
      } else if (!tab.dirty) {
        lastDraft.current.delete(tab.path);
      }
    }

    await saveSession({
      tabs: current.tabs.map((tab) => ({
        path: tab.path,
        scroll: Math.max(0, Math.round(positions.current.get(tab.path) ?? 0)),
        dirty: tab.dirty,
      })),
      activePath: current.activePath,
    });
  }, [positions]);

  useEffect(() => {
    let alive = true;

    void hydrateOnce().then((session) => {
      if (!alive) return;
      for (const { tab, scroll } of session.tabs) {
        positions.current.set(tab.path, scroll);
        lastDraft.current.set(tab.path, documentStore.get(tab.path));
        if (!tab.error) void watchFile(tab.path);
      }
      dispatch({
        type: 'restore',
        tabs: session.tabs.map(({ tab }) => tab),
        activePath: session.activePath,
      });
      markSessionReady();
      setReady(true);
    });

    return () => {
      alive = false;
    };
  }, [dispatch, positions]);

  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => void persist(), 500);
    return () => window.clearTimeout(timer);
  }, [ready, persist, state.tabs, state.activePath]);

  // Scroll offsets live outside React, so a periodic flush is still needed.
  useEffect(() => {
    if (!ready) return;
    const timer = window.setInterval(() => void persist(), SAVE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [ready, persist]);

  useEffect(() => registerSessionFlusher(persist), [persist]);

  useEffect(() => {
    // Installed once for the app lifetime. A per-mount listener would leave a
    // stale "preventDefault" handler after StrictMode's first unmount, which
    // is exactly what made the close button look dead.
    if (closeHookInstalled) return;
    closeHookInstalled = true;

    void getCurrentWindow().onCloseRequested((event) => {
      event.preventDefault();
      void closeWindowSafely();
    });
  }, []);
}
