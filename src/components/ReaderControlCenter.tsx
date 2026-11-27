import { useEffect, type ReactNode } from 'react';

import { ExtensionSlotView } from '../extensions';
import { usePreferencePatch } from '../hooks/usePreferences';
import { translate, type TranslationKey } from '../i18n/strings';
import { DEFAULT_PREFERENCES } from '../settings/preferences';
import { useReader } from '../state/ReaderContext';
import type { DirMode, Language, ThemeName } from '../state/types';

interface Props {
  open: boolean;
  onClose: () => void;
  onOpenFolder: () => void;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="control-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="control-field">
      <span className="control-field-head">
        <span>{label}</span>
        <span className="tabular-nums text-muted">{value}{unit}</span>
      </span>
      <input
        className="control-range"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  return (
    <label className="control-field">
      <span className="control-field-head"><span>{label}</span></span>
      <select
        className="control-select"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </label>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <div className="control-field">
      <span className="control-field-head"><span>{label}</span></span>
      <div className="segmented">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className={option.value === value ? 'active' : ''}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Switch({
  label,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className={`control-switch ${disabled ? 'disabled' : ''}`}>
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="switch-track" aria-hidden="true"><span className="switch-thumb" /></span>
    </label>
  );
}

export function ReaderControlCenter({ open, onClose, onOpenFolder }: Props) {
  const { state, dispatch } = useReader();
  const patch = usePreferencePatch();
  const preferences = state.preferences;
  const t = (key: TranslationKey) => translate(preferences.language, key);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const themeOptions: Array<{ value: ThemeName; label: string }> = [
    { value: 'paper', label: t('themePaper') },
    { value: 'light', label: t('themeLight') },
    { value: 'dark', label: t('themeDark') },
  ];

  return (
    <div
      className="control-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        dir={preferences.language === 'ar' ? 'rtl' : 'ltr'}
        role="dialog"
        aria-modal="true"
        aria-label={t('preferences')}
        className="control-center"
      >
        <header className="control-header">
          <div>
            <h2>{t('preferences')}</h2>
            <p className="text-[11px] text-muted">{t('livePreview')}</p>
          </div>
          <button type="button" className="win-button" onClick={onClose} aria-label={t('closePanel')}>×</button>
        </header>

        <div className="control-body">
          <Section title={t('typography')}>
            <Slider
              label={t('fontSize')}
              value={preferences.fontSize}
              min={13}
              max={24}
              unit="px"
              onChange={(fontSize) => patch({ fontSize })}
            />
            <Choice
              label={t('arabicTypeface')}
              value={preferences.arabicFont}
              options={[
                { value: 'plex', label: t('fontPlex') },
                { value: 'naskh', label: t('fontNaskh') },
                { value: 'system', label: t('fontSystem') },
              ]}
              onChange={(value) => patch({ arabicFont: value as typeof preferences.arabicFont })}
            />
            <Choice
              label={t('latinTypeface')}
              value={preferences.latinFont}
              options={[
                { value: 'inter', label: t('fontInter') },
                { value: 'serif', label: t('fontSerif') },
                { value: 'system', label: t('fontSystem') },
              ]}
              onChange={(value) => patch({ latinFont: value as typeof preferences.latinFont })}
            />
          </Section>

          <Section title={t('layout')}>
            <Slider
              label={t('columnWidth')}
              value={preferences.columnWidth}
              min={52}
              max={100}
              unit="ch"
              onChange={(columnWidth) => patch({ columnWidth })}
            />
            <Slider
              label={t('lineHeight')}
              value={preferences.lineHeight}
              min={1.3}
              max={2.3}
              step={0.05}
              onChange={(lineHeight) => patch({ lineHeight })}
            />
            <Switch
              label={t('showContents')}
              checked={preferences.showToc}
              onChange={(showToc) => patch({ showToc })}
            />
          </Section>

          <Section title={t('appearance')}>
            <div className="control-field">
              <span className="control-field-head"><span>{t('theme')}</span></span>
              <div className="theme-cards">
                {themeOptions.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={`theme-card theme-${option.value} ${preferences.theme === option.value ? 'active' : ''}`}
                    onClick={() => patch({ theme: option.value })}
                  >
                    <span className="theme-swatch" aria-hidden="true" />
                    <span>{option.label}</span>
                  </button>
                ))}
              </div>
            </div>
            <Segmented<DirMode>
              label={t('direction')}
              value={preferences.dirMode}
              options={[
                { value: 'auto', label: t('auto') },
                { value: 'ltr', label: t('ltr') },
                { value: 'rtl', label: t('rtl') },
              ]}
              onChange={(dirMode) => patch({ dirMode })}
            />
            <Segmented<Language>
              label={t('language')}
              value={preferences.language}
              options={[
                { value: 'en', label: 'English' },
                { value: 'ar', label: 'العربية' },
              ]}
              onChange={(language) => patch({ language })}
            />
          </Section>

          <Section title={t('workspace')}>
            <Switch
              label={t('folderToggle')}
              checked={preferences.folderSidebar}
              onChange={(folderSidebar) => patch({ folderSidebar })}
            />
            <button type="button" className="control-action" onClick={onOpenFolder}>
              {t('openFolder')}
            </button>
          </Section>

          <Section title={t('extensions')}>
            <Switch
              label={t('quickEditMode')}
              checked={preferences.quickEditEnabled}
              onChange={(quickEditEnabled) => patch({ quickEditEnabled })}
            />
            <Switch
              label={t('autoSaveDisk')}
              checked={preferences.quickEditAutoSave}
              disabled={!preferences.quickEditEnabled}
              onChange={(quickEditAutoSave) => patch({ quickEditAutoSave })}
            />
            <ExtensionSlotView slot="settings" />
          </Section>
        </div>

        <footer className="control-footer">
          <span>{t('savedAutomatically')}</span>
          <button
            type="button"
            className="control-action subtle"
            onClick={() => dispatch({
              type: 'preferences',
              preferences: { ...DEFAULT_PREFERENCES, language: preferences.language },
            })}
          >
            {t('resetDefaults')}
          </button>
        </footer>
      </section>
    </div>
  );
}
