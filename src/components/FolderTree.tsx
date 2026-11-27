import { useDeferredValue, useEffect, useMemo, useState } from 'react';

import { ExtensionSlotView } from '../extensions';
import { translate } from '../i18n/strings';
import { listMarkdownFiles } from '../lib/ipc';
import { useReader } from '../state/ReaderContext';

interface Props {
  root: string;
  activePath: string;
  onOpenFile: (path: string) => void;
  onOpenFolder: () => void;
  onClose: () => void;
}

interface FolderNode {
  name: string;
  relative: string;
  children: FolderNode[];
  isFile: boolean;
}

export function joinWorkspacePath(root: string, relative: string): string {
  const separator = root.includes('\\') ? '\\' : '/';
  return `${root.replace(/[\\/]+$/, '')}${separator}${relative.split('/').join(separator)}`;
}

function buildTree(paths: string[]): FolderNode[] {
  const root: FolderNode = { name: '', relative: '', children: [], isFile: false };

  for (const path of paths) {
    const parts = path.split('/').filter(Boolean);
    let cursor = root;
    parts.forEach((part, index) => {
      const isFile = index === parts.length - 1;
      let node = cursor.children.find((child) => child.name === part && child.isFile === isFile);
      if (!node) {
        node = {
          name: part,
          relative: parts.slice(0, index + 1).join('/'),
          children: [],
          isFile,
        };
        cursor.children.push(node);
      }
      cursor = node;
    });
  }

  const sort = (nodes: FolderNode[]): void => {
    nodes.sort((a, b) =>
      a.isFile !== b.isFile
        ? Number(a.isFile) - Number(b.isFile)
        : a.name.localeCompare(b.name, undefined, { numeric: true }),
    );
    nodes.forEach((node) => sort(node.children));
  };
  sort(root.children);
  return root.children;
}

function TreeNode({
  node,
  root,
  activePath,
  depth,
  onOpenFile,
}: {
  node: FolderNode;
  root: string;
  activePath: string;
  depth: number;
  onOpenFile: (path: string) => void;
}) {
  if (node.isFile) {
    const path = joinWorkspacePath(root, node.relative);
    return (
      <button
        type="button"
        dir="auto"
        title={path}
        className={`folder-file ${path === activePath ? 'active' : ''}`}
        onClick={() => onOpenFile(path)}
      >
        {node.name}
      </button>
    );
  }

  return (
    <details className="folder-group" open={depth === 0}>
      <summary dir="auto" title={node.relative}>{node.name}</summary>
      <div className="folder-children">
        {node.children.map((child) => (
          <TreeNode
            key={`${child.isFile ? 'f' : 'd'}:${child.relative}`}
            node={child}
            root={root}
            activePath={activePath}
            depth={depth + 1}
            onOpenFile={onOpenFile}
          />
        ))}
      </div>
    </details>
  );
}

export function FolderTree({ root, activePath, onOpenFile, onOpenFolder, onClose }: Props) {
  const { state } = useReader();
  const language = state.preferences.language;
  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);
  const [files, setFiles] = useState<string[]>([]);
  const [filter, setFilter] = useState('');
  const deferredFilter = useDeferredValue(filter);

  useEffect(() => {
    let alive = true;
    setFiles([]);
    if (root) {
      void listMarkdownFiles(root).then((paths) => {
        if (alive) setFiles(paths);
      });
    }
    return () => {
      alive = false;
    };
  }, [root]);

  const tree = useMemo(() => {
    const needle = deferredFilter.trim().toLocaleLowerCase();
    return buildTree(
      needle ? files.filter((path) => path.toLocaleLowerCase().includes(needle)) : files,
    );
  }, [files, deferredFilter]);

  return (
    <aside dir={language === 'ar' ? 'rtl' : 'ltr'} className="folder-rail flex shrink-0 flex-col overflow-hidden">
      <div className="flex h-9 shrink-0 items-center gap-1 border-b border-line px-2">
        <span className="ms-1 min-w-0 flex-1 truncate text-[11px] font-medium text-muted" title={root}>
          {root ? t('folder') : t('noFolder')}
        </span>
        <button type="button" className="win-button" onClick={onOpenFolder} title={t('openFolder')} aria-label={t('openFolder')}>
          +
        </button>
        <button type="button" className="win-button" onClick={onClose} title={t('closePanel')} aria-label={t('closePanel')}>
          ×
        </button>
      </div>

      {root ? (
        <>
          <div className="px-2 py-2">
            <input
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder={t('filterNotes')}
              aria-label={t('filterNotes')}
              className="folder-filter"
            />
          </div>
          <nav className="folder-list min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
            {tree.length === 0 ? (
              <p className="px-2 py-3 text-[11px] text-muted/70">{t('noNotes')}</p>
            ) : (
              tree.map((node) => (
                <TreeNode
                  key={`${node.isFile ? 'f' : 'd'}:${node.relative}`}
                  node={node}
                  root={root}
                  activePath={activePath}
                  depth={0}
                  onOpenFile={onOpenFile}
                />
              ))
            )}
          </nav>
        </>
      ) : (
        <div className="p-3">
          <button type="button" className="control-action" onClick={onOpenFolder}>
            {t('openFolder')}
          </button>
        </div>
      )}

      <ExtensionSlotView slot="sidebar" />
    </aside>
  );
}
