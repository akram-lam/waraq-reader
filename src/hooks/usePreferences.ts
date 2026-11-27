import { useCallback, useEffect, useRef } from 'react';

import { loadSettings, saveSettings } from '../lib/ipc';
import { patchPreferences } from '../settings/preferences';
import { useReader } from '../state/ReaderContext';
import type { ReaderPreferences } from '../state/types';

/** Hydrates from Rust JSON once, then writes changes back with a small debounce. */
export function usePreferences(): void {
  const { state, dispatch } = useReader();
  const hydrated = useRef(false);

  useEffect(() => {
    let alive = true;
    void loadSettings().then((preferences) => {
      if (!alive) return;
      hydrated.current = true;
      dispatch({ type: 'preferences', preferences });
    });
    return () => {
      alive = false;
    };
  }, [dispatch]);

  useEffect(() => {
    if (!hydrated.current) return;
    const timer = window.setTimeout(() => {
      void saveSettings(state.preferences);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [state.preferences]);
}

/** Single write path for every control in the Reader Control Center. */
export function usePreferencePatch(): (patch: Partial<ReaderPreferences>) => void {
  const { state, dispatch } = useReader();
  return useCallback(
    (patch: Partial<ReaderPreferences>) => {
      dispatch({
        type: 'preferences',
        preferences: patchPreferences(state.preferences, patch),
      });
    },
    [state.preferences, dispatch],
  );
}
