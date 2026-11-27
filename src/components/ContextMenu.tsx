import { useEffect, type RefObject } from 'react';
import { translate, type TranslationKey } from '../i18n/strings';
import { useReader } from '../state/ReaderContext';

export interface ContextMenuState {
  x: number;
  y: number;
}

interface Props {
  menu: ContextMenuState | null;
  menuRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onCopy: () => void;
  onSelectAll: () => void;
  onReload: () => void;
}

export function ContextMenu({ menu, menuRef, onClose, onCopy, onSelectAll, onReload }: Props) {
  const { state } = useReader();

  useEffect(() => {
    if (menu === null) return;

    const dismiss = (event: MouseEvent): void => {
      if (!menuRef.current?.contains(event.target as Node)) onClose();
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };

    window.addEventListener('mousedown', dismiss);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', dismiss);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu, menuRef, onClose]);

  if (menu === null) return null;

  const x = Math.min(menu.x, Math.max(8, window.innerWidth - 190));
  const y = Math.min(menu.y, Math.max(8, window.innerHeight - 150));
  const t = (key: TranslationKey) => translate(state.preferences.language, key);

  const items: Array<{ label: string; action: () => void }> = [
    { label: t('copy'), action: onCopy },
    { label: t('selectAll'), action: onSelectAll },
    { label: t('reloadFile'), action: onReload },
  ];

  return (
    <div
      ref={menuRef}
      role="menu"
      dir={state.preferences.language === 'ar' ? 'rtl' : 'ltr'}
      className="fixed z-50 w-44 rounded-xl border border-line bg-surface p-1.5 text-sm shadow-xl"
      style={{ left: x, top: y }}
    >
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          onClick={() => {
            item.action();
            onClose();
          }}
          className="block w-full rounded-lg px-3 py-2 text-start text-muted transition hover:bg-line/60 hover:text-ink"
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
