export type Language = 'en' | 'ar';
export type DirMode = 'auto' | 'ltr' | 'rtl';
export type ThemeName = 'paper' | 'light' | 'dark';
export type ArabicFont = 'plex' | 'naskh' | 'system';
export type LatinFont = 'inter' | 'serif' | 'system';

/** One persisted document. Rust mirrors this shape exactly (camelCase). */
export interface ReaderPreferences {
  fontSize: number;
  arabicFont: ArabicFont;
  latinFont: LatinFont;
  columnWidth: number;
  lineHeight: number;
  theme: ThemeName;
  dirMode: DirMode;
  language: Language;
  showToc: boolean;
  folderSidebar: boolean;
  /** Disabled by default: the shipped app remains a pure, lightweight reader. */
  quickEditEnabled: boolean;
  quickEditAutoSave: boolean;
}

/**
 * Tabs carry metadata only. Raw Markdown lives in `documentStore`, outside
 * React state, so opening a tenth tab never copies large strings through the
 * reducer or the context value.
 */
export interface Tab {
  path: string;
  title: string;
  error: string;
  revision: number;
  modifiedAt: number;
  /** True while a draft differs from the file on disk (shown as `•`). */
  dirty: boolean;
}

export interface ReaderState {
  tabs: Tab[];
  activePath: string;
  preferences: ReaderPreferences;
}

export type ReaderAction =
  | { type: 'open'; tab: Tab }
  | { type: 'restore'; tabs: Tab[]; activePath: string }
  | { type: 'activate'; path: string }
  | { type: 'close'; path: string }
  | { type: 'content'; path: string; modifiedAt: number; dirty?: boolean }
  | { type: 'saved'; path: string; modifiedAt: number }
  | { type: 'error'; path: string; error: string }
  | { type: 'preferences'; preferences: ReaderPreferences }
  | { type: 'cycle'; delta: number };

export const MAX_TABS = 12;
