import { MAX_TABS } from '../state/types';

/**
 * Raw Markdown lives here, not in React state. React re-renders are driven by
 * tiny tab metadata (`revision`, `modifiedAt`) while this bounded LRU keeps at
 * most MAX_TABS documents in memory — even when the reducer or context value
 * changes for unrelated reasons, no large string is copied or compared.
 */
class DocumentStore {
  private readonly cache = new Map<string, string>();

  get(path: string): string {
    const value = this.cache.get(path);
    if (value === undefined) return '';
    // Touch on read so the least recently viewed document is evicted first.
    this.cache.delete(path);
    this.cache.set(path, value);
    return value;
  }

  set(path: string, content: string): void {
    this.cache.delete(path);
    this.cache.set(path, content);
    while (this.cache.size > MAX_TABS) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) break;
      this.cache.delete(oldest);
    }
  }

  delete(path: string): void {
    this.cache.delete(path);
  }

  has(path: string): boolean {
    return this.cache.has(path);
  }

  /** Reads without touching LRU order — safe for background persistence. */
  peek(path: string): string | undefined {
    return this.cache.get(path);
  }
}

export const documentStore = new DocumentStore();
