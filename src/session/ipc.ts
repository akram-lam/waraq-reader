import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';

import { asBoolean, asNumber, asRecord, normalizePath } from '../lib/guards';

export const MAX_SESSION_TABS = 12;

export interface SessionTabPayload {
  path: string;
  scroll: number;
  dirty: boolean;
}

export interface SessionPayload {
  tabs: SessionTabPayload[];
  activePath: string;
}

/** Every field of session.json is untrusted: sanitize before it reaches state. */
export function sanitizeSession(value: unknown): SessionPayload {
  const record = asRecord(value);
  const seen = new Set<string>();
  const tabs: SessionTabPayload[] = [];

  if (Array.isArray(record.tabs)) {
    for (const item of record.tabs) {
      const tab = asRecord(item);
      const path = normalizePath(tab.path);
      if (!path || seen.has(path)) continue;
      seen.add(path);
      tabs.push({
        path,
        scroll: Math.max(0, Math.round(asNumber(tab.scroll))),
        dirty: asBoolean(tab.dirty),
      });
      if (tabs.length >= MAX_SESSION_TABS) break;
    }
  }

  const activePath = normalizePath(record.activePath);
  return {
    tabs,
    activePath: tabs.some((tab) => tab.path === activePath) ? activePath : (tabs[0]?.path ?? ''),
  };
}

export async function loadSession(): Promise<SessionPayload> {
  try {
    return sanitizeSession(await invoke('load_session'));
  } catch {
    return { tabs: [], activePath: '' };
  }
}

export async function saveSession(session: SessionPayload): Promise<void> {
  try {
    await invoke('save_session_state', { session });
  } catch {
    // A read-only config directory must never interrupt reading.
  }
}

/** Per-path queue: a save must never race an older pending draft write. */
const draftQueue = new Map<string, Promise<void>>();

function queueDraft(path: string, task: () => Promise<void>): Promise<void> {
  const previous = draftQueue.get(path) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  draftQueue.set(path, next);
  void next.catch(() => undefined).finally(() => {
    if (draftQueue.get(path) === next) draftQueue.delete(path);
  });
  return next;
}

export function writeDraft(path: string, content: string): Promise<void> {
  return queueDraft(path, async () => {
    try {
      await invoke('write_draft', { path, content });
    } catch {
      // Draft persistence is best-effort; the session still saves on close.
    }
  });
}

export async function readDraft(path: string): Promise<string | null> {
  try {
    const value: unknown = await invoke('read_draft', { path });
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
}

export function removeDraft(path: string): Promise<void> {
  return queueDraft(path, async () => {
    try {
      await invoke('remove_draft', { path });
    } catch {
      // Nothing to do: Rust removes stale drafts on the next session save.
    }
  });
}

/** Throws on failure so the editor can show an explicit error message. */
export async function saveFile(path: string, content: string): Promise<number> {
  const value: unknown = await invoke('save_file', { path, content });
  const modifiedAt = asNumber(value);
  return modifiedAt > 0 ? modifiedAt : Date.now();
}

/**
 * OS file associations can arrive before session hydration. Every open waits
 * for this promise so a restored dirty draft is never replaced by disk data.
 */
let resolveReady: (() => void) | undefined;
export const sessionReady = new Promise<void>((resolve) => {
  resolveReady = resolve;
});

export function markSessionReady(): void {
  resolveReady?.();
  resolveReady = undefined;
}

/**
 * A single durability barrier for every exit path (titlebar button, OS close,
 * taskbar close). `useSession` registers the real flush; StrictMode-safe.
 */
let sessionFlusher: (() => Promise<void>) | null = null;

export function registerSessionFlusher(flush: () => Promise<void>): () => void {
  sessionFlusher = flush;
  return () => {
    if (sessionFlusher === flush) sessionFlusher = null;
  };
}

export async function closeWindowSafely(): Promise<void> {
  try {
    await sessionFlusher?.();
  } finally {
    // `destroy()` needs core:window:allow-destroy. It skips closeRequested, so
    // there is no second prompt and no chance of a half-saved session.
    await getCurrentWindow().destroy();
  }
}
