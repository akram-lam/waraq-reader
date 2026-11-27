import { asBoolean, asNumber, asRecord } from '../lib/guards';
import type {
  ArabicFont,
  DirMode,
  Language,
  LatinFont,
  ReaderPreferences,
  ThemeName,
} from '../state/types';

export const DEFAULT_PREFERENCES: ReaderPreferences = {
  fontSize: 17,
  arabicFont: 'plex',
  latinFont: 'inter',
  columnWidth: 72,
  lineHeight: 1.75,
  theme: 'paper',
  dirMode: 'auto',
  language: 'en',
  showToc: true,
  folderSidebar: false,
  quickEditEnabled: false,
  quickEditAutoSave: false,
};

const ARABIC_FONTS: ArabicFont[] = ['plex', 'naskh', 'system'];
const LATIN_FONTS: LatinFont[] = ['inter', 'serif', 'system'];
const THEMES: ThemeName[] = ['paper', 'light', 'dark'];
const DIRECTIONS: DirMode[] = ['auto', 'ltr', 'rtl'];
const LANGUAGES: Language[] = ['en', 'ar'];

/** Font stacks are CSS-ready; glyph fallback handles mixed-script lines. */
export const FONT_STACKS = {
  arabic: {
    plex: '"IBM Plex Sans Arabic", "Segoe UI", Tahoma, sans-serif',
    naskh: '"Traditional Arabic", "Noto Naskh Arabic", "Times New Roman", serif',
    system: 'Tahoma, "Segoe UI", sans-serif',
  } satisfies Record<ArabicFont, string>,
  latin: {
    inter: '"Inter Variable", system-ui, -apple-system, sans-serif',
    serif: 'Georgia, "Times New Roman", serif',
    system: 'system-ui, -apple-system, "Segoe UI", sans-serif',
  } satisfies Record<LatinFont, string>,
};

function pick<T extends string>(value: unknown, allowed: T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Mirrors Rust's `ReaderSettings::sanitized`. IPC and JSON are untrusted. */
export function sanitizePreferences(value: unknown): ReaderPreferences {
  const record = asRecord(value);
  const defaults = DEFAULT_PREFERENCES;

  const fontSize = asNumber(record.fontSize, defaults.fontSize);
  const columnWidth = asNumber(record.columnWidth, defaults.columnWidth);
  const lineHeight = asNumber(record.lineHeight, defaults.lineHeight);

  return {
    fontSize: Math.round(clamp(fontSize, 13, 24)),
    arabicFont: pick(record.arabicFont, ARABIC_FONTS, defaults.arabicFont),
    latinFont: pick(record.latinFont, LATIN_FONTS, defaults.latinFont),
    columnWidth: Math.round(clamp(columnWidth, 52, 100)),
    lineHeight: Number(clamp(lineHeight, 1.3, 2.3).toFixed(2)),
    theme: pick(record.theme, THEMES, defaults.theme),
    dirMode: pick(record.dirMode, DIRECTIONS, defaults.dirMode),
    language: pick(record.language, LANGUAGES, defaults.language),
    showToc: asBoolean(record.showToc, defaults.showToc),
    folderSidebar: asBoolean(record.folderSidebar, defaults.folderSidebar),
    quickEditEnabled: asBoolean(record.quickEditEnabled, defaults.quickEditEnabled),
    quickEditAutoSave: asBoolean(record.quickEditAutoSave, defaults.quickEditAutoSave),
  };
}

export function patchPreferences(
  base: ReaderPreferences,
  patch: Partial<ReaderPreferences>,
): ReaderPreferences {
  return sanitizePreferences({ ...base, ...patch });
}

export function initialPreferences(): ReaderPreferences {
  const systemLanguage =
    typeof navigator !== 'undefined' && typeof navigator.language === 'string'
      ? navigator.language.toLowerCase()
      : '';
  return { ...DEFAULT_PREFERENCES, language: systemLanguage.startsWith('ar') ? 'ar' : 'en' };
}
