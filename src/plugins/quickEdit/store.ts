/**
 * Per-tab edit/read state, kept outside React. A tab keeps its own mode when
 * you switch away and back. The host's `editor:mode` event is the ONLY write
 * path from the UI, so the reader core and this store can never disagree.
 */
const modes = new Map<string, boolean>();
let currentPath = '';
let editMode = false;
const listeners = new Set<() => void>();

function publish(next: boolean): void {
  if (editMode === next) return;
  editMode = next;
  listeners.forEach((listener) => listener());
}

export function getEditMode(): boolean {
  return editMode;
}

/** Called on document switch; the caller then emits the mode to the host. */
export function setActivePath(path: string): void {
  currentPath = path;
  publish(modes.get(path) ?? false);
}

/** Applied from the host event — never called directly by buttons or keys. */
export function applyEditMode(next: boolean, path = currentPath): void {
  if (path) modes.set(path, next);
  if (!path || path === currentPath) publish(next);
}

export function subscribeEditMode(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function resetModes(): void {
  modes.clear();
  currentPath = '';
  publish(false);
}
