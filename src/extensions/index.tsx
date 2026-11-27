import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import type { Language } from '../state/types';

/**
 * Stable integration points for optional modules (quick edit, PDF export,
 * spelling, ...). An extension receives only this host — it never imports the
 * reader's components, reducer or document store, so the core stays untouched.
 */
export type ExtensionSlot = 'titlebar' | 'sidebar' | 'statusbar' | 'reader' | 'settings';
export type ExtensionEvent =
  | 'document:open'
  | 'document:change'
  | 'settings:change'
  | 'editor:mode';

export interface ExtensionEventPayload {
  editMode?: boolean;
}

export interface DocumentSnapshot {
  path: string;
  title: string;
  content: string;
  revision: number;
  dirty: boolean;
}

export interface ExtensionConfig {
  language: Language;
  /** 0 disables autosave. The quick editor turns 2 seconds into 2000. */
  autoSaveDelayMs: number;
}

export interface ReaderHostActions {
  updateDocument(content: string): void;
  /** Omit `path` for the active tab; a dirty tab can also be saved by path. */
  saveDocument(path?: string): Promise<boolean>;
}

export interface ReaderHost {
  getSnapshot(): DocumentSnapshot | null;
  getConfig(): ExtensionConfig;
  updateDocument(content: string): void;
  saveDocument(path?: string): Promise<boolean>;
  emit(event: ExtensionEvent, payload?: ExtensionEventPayload): void;
  registerCommand(id: string, run: () => void): () => void;
  registerPanel(slot: ExtensionSlot, id: string, node: ReactNode): () => void;
  on(event: ExtensionEvent, handler: (payload?: ExtensionEventPayload) => void): () => void;
}

export interface ReaderExtension {
  id: string;
  title: string;
  activate(host: ReaderHost): void | (() => void);
}

/** Statically imported future modules can still self-register at module scope. */
const modules: ReaderExtension[] = [];

export function registerExtension(extension: ReaderExtension): void {
  if (!modules.some((item) => item.id === extension.id)) modules.push(extension);
}

export function defineExtension(extension: ReaderExtension): ReaderExtension {
  return extension;
}

interface Registry {
  panels: Map<ExtensionSlot, Map<string, ReactNode>>;
  commands: Map<string, () => void>;
  listeners: Map<ExtensionEvent, Set<(payload?: ExtensionEventPayload) => void>>;
}

interface ExtensionContextValue {
  host: ReaderHost;
  registry: Registry;
  config: ExtensionConfig;
  version: number;
}

const ExtensionContext = createContext<ExtensionContextValue | null>(null);

export function ExtensionProvider({
  children,
  snapshot,
  actions,
  config,
  extensions = [],
}: {
  children: ReactNode;
  snapshot: () => DocumentSnapshot | null;
  actions: ReaderHostActions;
  config: ExtensionConfig;
  extensions?: ReaderExtension[];
}) {
  const registry = useRef<Registry>({
    panels: new Map(),
    commands: new Map(),
    listeners: new Map(),
  });
  const [version, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((value) => value + 1), []);

  // Config changes (e.g. the autosave switch) must not re-activate extensions.
  const configRef = useRef(config);
  configRef.current = config;

  const emit = useCallback((event: ExtensionEvent, payload?: ExtensionEventPayload): void => {
    registry.current.listeners.get(event)?.forEach((handler) => handler(payload));
  }, []);

  const host = useMemo<ReaderHost>(
    () => ({
      getSnapshot: snapshot,
      getConfig: () => configRef.current,
      updateDocument: actions.updateDocument,
      saveDocument: actions.saveDocument,
      emit,
      registerCommand(id, run) {
        registry.current.commands.set(id, run);
        bump();
        return () => {
          registry.current.commands.delete(id);
          bump();
        };
      },
      registerPanel(slot, id, node) {
        let panels = registry.current.panels.get(slot);
        if (!panels) {
          panels = new Map();
          registry.current.panels.set(slot, panels);
        }
        panels.set(id, node);
        bump();
        return () => {
          panels?.delete(id);
          bump();
        };
      },
      on(event, handler) {
        let handlers = registry.current.listeners.get(event);
        if (!handlers) {
          handlers = new Set();
          registry.current.listeners.set(event, handlers);
        }
        handlers.add(handler);
        return () => {
          handlers?.delete(handler);
        };
      },
    }),
    [snapshot, actions, emit, bump],
  );

  useEffect(() => {
    const cleanups = [...modules, ...extensions]
      .map((extension) => extension.activate(host))
      .filter((cleanup): cleanup is () => void => typeof cleanup === 'function');
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [host, extensions]);

  const value = useMemo(
    () => ({ host, registry: registry.current, config, version }),
    [host, config, version],
  );

  return <ExtensionContext.Provider value={value}>{children}</ExtensionContext.Provider>;
}

function useExtensionContext(): ExtensionContextValue {
  const value = useContext(ExtensionContext);
  if (!value) throw new Error('Extensions must be used inside <ExtensionProvider>.');
  return value;
}

export function useExtensionHost(): ReaderHost {
  return useExtensionContext().host;
}

export function useExtensionConfig(): ExtensionConfig {
  return useExtensionContext().config;
}

/** Emitted by the reader core; delivered only to subscribed extensions. */
export function useExtensionEvents(): (event: ExtensionEvent, payload?: ExtensionEventPayload) => void {
  return useExtensionHost().emit;
}

export function ExtensionSlotView({ slot }: { slot: ExtensionSlot }) {
  const { registry, version } = useExtensionContext();
  void version; // re-render when a module registers or removes a panel
  const panels = Array.from(registry.panels.get(slot)?.entries() ?? []);
  return <>{panels.map(([id, node]) => <Fragment key={id}>{node}</Fragment>)}</>;
}
