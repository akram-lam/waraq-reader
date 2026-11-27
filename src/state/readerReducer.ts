import { initialPreferences } from '../settings/preferences';
import type { ReaderAction, ReaderState } from './types';
import { MAX_TABS } from './types';

export function createInitialState(): ReaderState {
  return {
    tabs: [],
    activePath: '',
    preferences: initialPreferences(),
  };
}

export function readerReducer(state: ReaderState, action: ReaderAction): ReaderState {
  switch (action.type) {
    case 'open': {
      const existing = state.tabs.find((tab) => tab.path === action.tab.path);
      if (existing) {
        return { ...state, activePath: existing.path };
      }

      const tabs = [...state.tabs, action.tab];
      const overflow = Math.max(0, tabs.length - MAX_TABS);
      const trimmed =
        overflow === 0
          ? tabs
          : tabs.filter((tab, index) => index >= overflow || tab.path === action.tab.path);

      return { ...state, tabs: trimmed, activePath: action.tab.path };
    }

    case 'restore': {
      const tabs = action.tabs.slice(0, MAX_TABS);
      const activePath = tabs.some((tab) => tab.path === action.activePath)
        ? action.activePath
        : (tabs[0]?.path ?? '');
      return { ...state, tabs, activePath };
    }

    case 'activate':
      return state.tabs.some((tab) => tab.path === action.path)
        ? { ...state, activePath: action.path }
        : state;

    case 'close': {
      const index = state.tabs.findIndex((tab) => tab.path === action.path);
      if (index < 0) return state;

      const tabs = state.tabs.filter((tab) => tab.path !== action.path);
      const nextActive =
        state.activePath === action.path
          ? (tabs[Math.min(index, tabs.length - 1)]?.path ?? '')
          : state.activePath;

      return { ...state, tabs, activePath: nextActive };
    }

    case 'content': {
      let changed = false;
      const tabs = state.tabs.map((tab) => {
        if (tab.path !== action.path) return tab;
        changed = true;
        return {
          ...tab,
          modifiedAt: action.modifiedAt,
          // An external disk change replaces the view; unsaved drafts stay
          // untouched because the bridge never dispatches `content` for them.
          dirty: action.dirty ?? false,
          error: '',
          revision: tab.revision + 1,
        };
      });
      return changed ? { ...state, tabs } : state;
    }

    case 'saved': {
      let changed = false;
      const tabs = state.tabs.map((tab) => {
        if (tab.path !== action.path) return tab;
        changed = true;
        return {
          ...tab,
          modifiedAt: action.modifiedAt,
          dirty: false,
          revision: tab.revision + 1,
        };
      });
      return changed ? { ...state, tabs } : state;
    }

    case 'error': {
      let changed = false;
      const tabs = state.tabs.map((tab) => {
        if (tab.path !== action.path || tab.error === action.error) return tab;
        changed = true;
        return { ...tab, error: action.error, revision: tab.revision + 1 };
      });
      return changed ? { ...state, tabs } : state;
    }

    case 'preferences':
      return { ...state, preferences: action.preferences };

    case 'cycle': {
      if (state.tabs.length < 2) return state;
      const index = state.tabs.findIndex((tab) => tab.path === state.activePath);
      const safeIndex = index < 0 ? 0 : index;
      const next =
        (safeIndex + action.delta + state.tabs.length) % state.tabs.length;
      return { ...state, activePath: state.tabs[next]?.path ?? state.activePath };
    }

    default:
      return state;
  }
}
