import { createContext, useContext, useMemo, useReducer, type ReactNode } from 'react';
import { createInitialState, readerReducer } from './readerReducer';
import type { ReaderAction, ReaderState } from './types';

interface ReaderContextValue {
  state: ReaderState;
  dispatch: React.Dispatch<ReaderAction>;
}

const ReaderContext = createContext<ReaderContextValue | null>(null);

export function ReaderProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(readerReducer, undefined, createInitialState);
  const value = useMemo(() => ({ state, dispatch }), [state]);

  return <ReaderContext.Provider value={value}>{children}</ReaderContext.Provider>;
}

export function useReader(): ReaderContextValue {
  const value = useContext(ReaderContext);
  if (value === null) {
    throw new Error('useReader must be used inside <ReaderProvider>.');
  }
  return value;
}
