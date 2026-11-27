import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';

import { initialPreferences, sanitizePreferences } from '../settings/preferences';
import type { ReaderPreferences } from '../state/types';
import { asNumber, asRecord, asString, normalizePath } from './guards';

export const EVENT_OPEN_FILE = 'reader-open-file';
export const EVENT_FILE_CHANGED = 'reader-file-changed';

export interface FileContentPayload {
  path: string;
  content: string;
  modifiedAt: number;
}

export function parseFileContent(value: unknown, fallbackPath = ''): FileContentPayload {
  const record = asRecord(value);
  return {
    path: normalizePath(record.path) || fallbackPath,
    content: asString(record.content),
    modifiedAt: asNumber(record.modifiedAt),
  };
}

export async function readFile(path: string): Promise<FileContentPayload> {
  return parseFileContent(await invoke('read_file', { path }), path);
}

export async function takePendingFiles(): Promise<string[]> {
  try {
    const value: unknown = await invoke('take_pending_files');
    return Array.isArray(value)
      ? value.map(normalizePath).filter((path) => path.length > 0)
      : [];
  } catch {
    return [];
  }
}

export async function watchFile(path: string): Promise<void> {
  try {
    await invoke('watch_file', { path });
  } catch {
    // A failed watcher must never interrupt reading.
  }
}

export async function unwatchFile(path: string): Promise<void> {
  try {
    await invoke('unwatch_file', { path });
  } catch {
    // Nothing to do: the Rust side is already tolerant.
  }
}

/**
 * Resolves a relative image through Rust, which validates the path and grants
 * a single-file asset-protocol allowance before we build the `asset:` URL.
 */
export async function resolveImageSrc(raw: string, markdownPath: string): Promise<string | null> {
  try {
    const value: unknown = await invoke('resolve_image_path', {
      markdownPath,
      src: raw,
    });
    if (typeof value !== 'string' || value.length === 0) return null;
    return convertFileSrc(value);
  } catch {
    return null;
  }
}

export async function onFileOpened(handler: (path: string) => void): Promise<UnlistenFn> {
  return listen(EVENT_OPEN_FILE, (event) => {
    const path = normalizePath(asRecord(event.payload).path);
    if (path) handler(path);
  });
}

export async function onFileChanged(
  handler: (payload: FileContentPayload) => void,
): Promise<UnlistenFn> {
  return listen(EVENT_FILE_CHANGED, (event) => {
    const payload = parseFileContent(event.payload);
    if (payload.path) handler(payload);
  });
}

export async function loadSettings(): Promise<ReaderPreferences> {
  try {
    return sanitizePreferences(await invoke('load_settings'));
  } catch {
    return initialPreferences();
  }
}

export async function saveSettings(preferences: ReaderPreferences): Promise<void> {
  try {
    await invoke('save_settings', { settings: preferences });
  } catch {
    // A read-only config directory must never interrupt reading.
  }
}

/** Relative Markdown paths only; the folder listing stays tiny. */
export async function listMarkdownFiles(root: string): Promise<string[]> {
  try {
    const value: unknown = await invoke('list_markdown_files', { root });
    return Array.isArray(value)
      ? value.map(normalizePath).filter((path) => path.length > 0)
      : [];
  } catch {
    return [];
  }
}
