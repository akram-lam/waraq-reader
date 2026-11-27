# Waraq — A Calm Markdown Reader & Editor

> مرحباً بك في **وَرَق** — قارئ ومحرّر Markdown خفيف، سريع، ومستقر. يفتح ملفات `.md` بجودة عرض قريبة من Obsidian، boasting واجهة عربية/إنجليزية ذكية، واستعادة تلقائية لجلسة العمل والمسودات. صُمّم ليبدو كامتداد طبيعي لنافذة Windows Notepad: شريط مدمج بارتفاع 38px، أزرار نافذة واضحة، وتشغيل فوري دون تعقيد.

Waraq is a small, native-feeling Markdown reader built with **Tauri v2**, **Rust**, and **React**. It opens `.md` / `.markdown` files instantly, renders GitHub-flavoured Markdown and Obsidian-style callouts faithfully, and keeps your tabs, scroll positions, and unsaved drafts safe across restarts. The Quick-Edit plugin is completely optional and stays out of the way until you enable it.

<img width="1376" height="768" alt="تطبيق ورق" src="https://github.com/user-attachments/assets/7bb0e720-95ab-49cd-ac8a-e856ffa1ca3f" />

---

## Part I — For Users

### 1. Overview

Most Markdown readers are either too heavy for a quick note or too plain for a real document. Waraq sits in the middle: the rendering quality of a modern knowledge tool, packaged in a tiny native window that starts fast and never gets in your way.

- **Native shell, web-grade rendering.** Rust owns the window, filesystem, watchers, and durability; React owns only the visible document surface.
- **Familiar window chrome.** A single 38px custom titlebar with a fixed left-aligned LTR control order (Close → Maximize/Restore → Minimize), tabs, and drag-on-empty-space only.
- **Default file handler.** The installer registers `Markdown Document` for `.md` and `.markdown`, so double-clicking a note opens it in Waraq.
- **Single instance.** Opening a second file focuses the running window and forwards the path instead of spawning another process.

### 2. Features

- **Faithful Markdown rendering** — GFM tables, task lists, footnotes, fenced code with Prism highlighting, KaTeX math (inline and block), Obsidian callouts with collapsible variants, and safe local images resolved per document through Rust. All generated HTML is sanitized before it reaches the DOM.
- **Smart bilingual display** — Arabic and English coexist naturally. Paragraphs use `dir="auto"` with `unicode-bidi: plaintext`, so Arabic flows RTL and English flows LTR in the same document; the whole UI can be switched between English and العربية from the control center.
- **Automatic session and draft recovery** — Open tabs, the active file, scroll offsets, and dirty state are persisted atomically to `session.json` in the app config directory. Unsaved edits live in hashed draft files under `drafts/`. Closing a dirty tab asks you to **Save / Discard / Cancel**, and closing the window flushes everything before `destroy()`.
- **Isolated extension architecture** — Features are plugins, not core code. **Quick-Edit** is disabled by default; enabling it adds a pencil button and `Ctrl/Cmd + E` to switch modes, `Ctrl/Cmd + S` to save, and a lazily-loaded editor chunk. Each tab remembers its own read/edit mode, and disabling the plugin removes its panels immediately.
- **Live external updates** — A debounced parent-directory watcher reloads files changed in your favourite editor, while self-write tokens prevent Waraq's own saves from reloading over your cursor.

### 3. Getting Started

**Prerequisites**

- Node.js 20.19+ or 22.12+ (required by Vite 8) and npm
- Rust 1.91+ (`rustup`)
- Tauri v2 system prerequisites for your platform (WebView2 on Windows; GTK/WebKit packages on Linux; Xcode on macOS)

```bash
git clone https://github.com/<owner>/waraq-reader.git
cd waraq-reader
npm install
```

Run the development build with hot reload:

```bash
npm run tauri dev
```

Build the production installers:

```bash
npm run tauri build
```

`beforeBuildCommand` runs `npm run build` automatically. The release profile uses `lto = true`, `codegen-units = 1`, `opt-level = "z"`, `strip = true`, and `panic = "abort"` to keep the binary small. Installers appear in:

```text
src-tauri/target/release/bundle/msi/    # Windows MSI
src-tauri/target/release/bundle/nsis/   # Windows NSIS
src-tauri/target/release/bundle/deb/    # Linux DEB
src-tauri/target/release/bundle/macos/  # macOS DMG
```

---

## Part II — For Developers

### 4. Tech Stack

| Technology | Role in Waraq |
| --- | --- |
| **Tauri v2** | Native application shell, custom titlebar, window permissions, file association, single-instance handling, CSP, and the asset protocol scope. Frontend assets are served from a hardened local origin. |
| **Rust** | All privileged work: reading/writing files, atomic session/settings/draft persistence, directory watching with self-write suppression, path canonicalization, and the safe per-image asset allowance. Commands are exposed through `tauri::generate_handler!`. |
| **React 19** | The entire UI tree: titlebar, tabs, reader, TOC, search, control center, status bar, dialogs, and extension slots. Only the active tab is rendered; the rest stay as raw text outside React. |
| **TypeScript** | Strict, `noUncheckedIndexedAccess` typed contracts between React and Rust IPC (`FileContent`, `Tab`, `ReaderPreferences`, `DocumentSnapshot`), plus defensive guards for every untrusted IPC payload. |
| **Tailwind CSS 4** | Utility-first styling through the Vite plugin, with reader-specific CSS variables (`--reader-*`) for fonts, line height, column width, and themes. |

Supporting libraries: `markdown-it` (+ footnote/task-list plugins), `DOMPurify`, `KaTeX`, `PrismJS`, `notify`, `serde`/`serde_json`, and the Tauri dialog/single-instance plugins.

### 5. Project Structure

```text
waraq-reader/
├─ index.html                    # HTML mount point for Vite
├─ package.json                  # Scripts: dev, build, preview, tauri
├─ package-lock.json
├─ tsconfig.json                 # Project references
├─ tsconfig.app.json             # Strict frontend compiler options
├─ tsconfig.node.json            # Vite config compiler options
├─ vite.config.ts                # React/Tailwind build, port 1420, no sourcemaps
├─ .gitignore                    # Ignores node_modules, dist, target, caches, .env
├─ README.md                     # This document
├─ LICENSE                       # MIT license
├─ scripts/
│  └─ make_icons.py              # Dependency-free generator for the minimal icons
├─ src/
│  ├─ main.tsx                   # React root + ErrorBoundary
│  ├─ App.tsx                    # Host state, reader surface, dirty-tab dialog, plugin loading
│  ├─ index.css                  # Tailwind layer + reader/dialog/editor styles
│  ├─ components/
│  │  ├─ UnifiedTitleBar.tsx     # 38px titlebar, LTR controls, tabs, safe close, middle-click close
│  │  ├─ MarkdownView.tsx        # Sanitized HTML, image resolution, search marks, scroll/TOC sync
│  │  ├─ TableOfContents.tsx     # Collapsible heading rail
│  │  ├─ SearchBar.tsx           # In-document search with match counter
│  │  ├─ FolderTree.tsx          # Workspace sidebar, bounded Markdown file list
│  │  ├─ StatusBar.tsx           # Word count, reading time, dirty flag, path
│  │  ├─ ReaderControlCenter.tsx # Typography/layout/theme/language/extension settings
│  │  ├─ ContextMenu.tsx         # Right-click copy / select all / reload
│  │  ├─ EmptyState.tsx          # First-run open-file prompt
│  │  └─ ErrorBoundary.tsx       # Safe fallback UI; diagnostics only in DEV
│  ├─ extensions/
│  │  └─ index.tsx               # defineExtension, host API, isolated panel slots
│  ├─ hooks/
│  │  ├─ useFileBridge.ts        # open/reload/disk-change events, dirty-tab reload guard
│  │  ├─ usePreferences.ts       # Loaded settings + patch persistence
│  │  └─ useSession.ts           # Restore session, register the single flush hook
│  ├─ i18n/
│  │  └─ strings.ts              # English/Arabic UI strings and TranslationKey
│  ├─ lib/
│  │  ├─ documentStore.ts        # Bounded in-memory LRU of raw Markdown (off-React)
│  │  ├─ guards.ts               # Runtime validation helpers for IPC payloads
│  │  ├─ ipc.ts                  # Typed invoke/listen wrappers and event names
│  │  └─ markdown.ts             # markdown-it pipeline, sanitizer, callouts, code, math
│  ├─ plugins/
│  │  └─ quickEdit/
│  │     ├─ index.tsx            # Plugin activation, mode events, shortcut cleanup
│  │     ├─ store.ts             # Per-tab edit/read state, host-event-only writes
│  │     ├─ QuickEditor.tsx      # Lazily imported textarea, autosave, Ctrl+S / Escape
│  │     └─ QuickEditButton.tsx  # Pencil button injected into the titlebar
│  ├─ session/
│  │  └─ ipc.ts                  # Session/draft commands, flush registry, safe close
│  ├─ settings/
│  │  └─ preferences.ts          # Defaults, font stacks, sanitize/patch helpers
│  ├─ state/
│  │  ├─ types.ts                # ReaderPreferences, Tab, RenderedDocument types
│  │  ├─ tab.ts                  # Tab factory
│  │  ├─ readerReducer.ts        # Open/close/content/saved/preferences actions
│  │  └─ ReaderContext.tsx       # React context provider around the reducer
│  └─ types/
│     └─ markdown-plugins.d.ts   # Ambient types for markdown-it plugins
└─ src-tauri/
   ├─ build.rs                   # tauri-build code generation
   ├─ Cargo.toml                 # Dependencies + optimized [profile.release]
   ├─ Cargo.lock
   ├─ tauri.conf.json            # Window, CSP, bundle icons, file associations, devtools off
   ├─ capabilities/
   │  └─ default.json            # Core/dialog/window permissions for the custom titlebar
   ├─ icons/                     # 32/128/256 PNG, ICO, and source icon
   ├─ gen/schemas/               # Generated config schemas (tracked for IDE validation)
   └─ src/
      ├─ main.rs                 # Binary entry point
      ├─ lib.rs                  # Builder, plugins, command registration, run events
      ├─ commands.rs             # read_file, save_file, image scope, session/draft IPC
      ├─ session.rs              # Atomic writer, session.json, hashed drafts
      ├─ settings.rs             # settings.json load/save with sanitization
      ├─ state.rs                # AppState, watcher registry, self-write tokens
      ├─ watcher.rs              # Parent-directory watch, debounce, echo suppression
      └─ open_files.rs           # argv/file-URL parsing and single-instance forwarding
```

### 6. Architecture & Extension Model

**React ↔ Rust IPC.** The frontend never touches the filesystem directly. It calls typed wrappers in `src/lib/ipc.ts` and `src/session/ipc.ts`, which map to `#[tauri::command]` functions in `src-tauri/src/commands.rs`. Rust returns plain serializable structs (`FileContent`, `Session`, `ReaderSettings`); TypeScript validates them again with `src/lib/guards.ts` because IPC payloads are treated as untrusted. Reverse traffic uses Tauri events: `reader-open-file` for files delivered by the OS and `reader-file-changed` for external edits.

**Why the reader stays light.** Raw Markdown for up to 12 tabs lives in `lib/documentStore.ts`, a bounded LRU outside React. Only the active tab is converted to HTML and mounted; switching tabs preserves scroll position without keeping a dozen DOM trees alive. `App.tsx` subscribes to `editor:mode` and re-renders the active document from the store on demand, so leaving edit mode shows the newest text even before a disk save.

**Durability and watchers.** `session.rs::atomic_write` writes a temp file in the same directory, flushes it, renames it, and then best-effort flushes the directory entry — a crash can leave either the old file or the complete new one. `closeWindowSafely()` calls `save_session_state` before destroying the window, and the close-request handler is installed exactly once to avoid a stale StrictMode handler swallowing the close. The watcher watches the *parent directory* (editors replace inodes), debounces bursts, compares content, and consumes a hash token registered before Waraq's own save so it never reloads over active typing.

**Plugins are slots, not forks.** `src/extensions/index.tsx` exposes a small host API: `registerPanel(slot, id, node)`, `on(event)`, `emit(event)`, `getSnapshot()`, and `updateDocument()` / `saveDocument()`. Slots currently exist in the titlebar, reader, settings, status bar, and sidebar. Quick-Edit demonstrates the pattern:

1. It is imported dynamically only while `quickEditEnabled` is true; its editor is a second, even lazier `React.lazy` chunk.
2. It never mutates core state directly — every mode change goes through `host.emit('editor:mode', …)`, which is the single source of truth.
3. Per-tab modes live in the plugin's own `store.ts`; tab switches re-publish the active mode.
4. Every listener it registers has a matching teardown, and disabling the plugin forces the core back to read mode immediately.

**Security boundaries.** A strict CSP is set in `tauri.conf.json`; local images are added to the asset scope one file at a time (SVG is excluded as active content); `save_file` canonicalizes the target and accepts only existing Markdown extensions; rendered HTML is sanitized with DOMPurify; and production builds disable devtools and the global Tauri API while keeping console output silent outside development.
