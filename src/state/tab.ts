import { basename } from '../lib/guards';
import type { Tab } from './types';

/** Metadata only — never put Markdown content into a Tab. */
export function makeTab(path: string, modifiedAt: number, error = '', dirty = false): Tab {
  return {
    path,
    title: basename(path),
    error,
    modifiedAt,
    dirty,
    revision: 1,
  };
}
