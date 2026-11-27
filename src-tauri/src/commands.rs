use std::ffi::OsStr;
use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager, State};
use tauri::Url;

use crate::state::{consume_self_write, modified_millis, watch_key, AppState, FileContent};

const IMAGE_EXTENSIONS: [&str; 8] = ["png", "jpg", "jpeg", "gif", "webp", "avif", "bmp", "ico"];

/// Drains the paths captured before the webview was ready.
#[tauri::command]
pub fn take_pending_files(state: State<'_, AppState>) -> Vec<String> {
    state.take_pending()
}

/// Reads bytes in Rust and decodes lossily: malformed UTF-8 must degrade to
/// replacement characters, never to an application error.
#[tauri::command]
pub fn read_file(path: String) -> Result<FileContent, String> {
    let file = Path::new(path.trim());
    if !file.is_file() {
        return Err("The file no longer exists or is not a file.".to_owned());
    }

    let bytes = std::fs::read(file).map_err(|error| format!("Could not read file: {error}"))?;
    // One bad byte must not make an otherwise readable document disappear.
    let content = String::from_utf8_lossy(&bytes).into_owned();
    let modified_at = modified_millis(file);

    Ok(FileContent {
        path,
        content,
        modified_at,
    })
}

#[tauri::command]
pub fn watch_file(app: AppHandle, path: String, state: State<'_, AppState>) -> Result<(), String> {
    crate::watcher::start(app, path, state)
}

#[tauri::command]
pub fn unwatch_file(path: String, state: State<'_, AppState>) -> Result<(), String> {
    state.remove_watcher(&watch_key(&path));
    Ok(())
}

/// Resolves an image reference found in a Markdown document.
///
/// Only local raster images are accepted. SVG is deliberately excluded because
/// an SVG can carry active content. The resolved file is added to the asset
/// protocol scope *for this file only*, then returned so the frontend can wrap
/// it with `convertFileSrc`. Nothing is ever exposed by a broad wildcard.
#[tauri::command]
pub fn resolve_image_path(app: AppHandle, markdown_path: String, src: String) -> Option<String> {
    let src = src.trim();
    if src.is_empty() {
        return None;
    }

    // These are handled directly by the webview; no disk access is needed.
    if src.starts_with("asset:")
        || src.starts_with("data:")
        || src.starts_with("blob:")
        || src.to_ascii_lowercase().starts_with("http://")
        || src.to_ascii_lowercase().starts_with("https://")
    {
        return None;
    }

    let candidate = if src.to_ascii_lowercase().starts_with("file://") {
        Url::parse(src).ok()?.to_file_path().ok()?
    } else {
        let raw = PathBuf::from(src);
        if raw.is_absolute() {
            raw
        } else {
            Path::new(markdown_path.trim())
                .parent()
                .unwrap_or_else(|| Path::new("."))
                .join(raw)
        }
    };

    // canonicalize normalizes `..` and symlinks; keep a best-effort fallback
    // for files that are being replaced by an editor at this exact moment.
    let resolved = candidate.canonicalize().unwrap_or(candidate);
    if !resolved.is_file() || !has_allowed_image_extension(&resolved) {
        return None;
    }

    app.asset_protocol_scope().allow_file(&resolved).ok()?;

    let text = resolved.to_string_lossy().into_owned();
    Some(text.strip_prefix(r"\\?\").unwrap_or(&text).to_owned())
}

fn has_allowed_image_extension(path: &Path) -> bool {
    let Some(extension) = path.extension().and_then(OsStr::to_str) else {
        return false;
    };
    let extension = extension.to_ascii_lowercase();
    IMAGE_EXTENSIONS.contains(&extension.as_str())
}

/// Returns the persisted control-center document, or safe defaults.
#[tauri::command]
pub fn load_settings(app: AppHandle) -> crate::settings::ReaderSettings {
    crate::settings::load(&app)
}

#[tauri::command]
pub fn save_settings(app: AppHandle, settings: crate::settings::ReaderSettings) -> Result<(), String> {
    crate::settings::save(&app, settings)
}

/// Atomic save for the optional quick-edit plugin. Restricted to existing
/// Markdown files so a renderer compromise cannot turn into arbitrary writes.
#[tauri::command]
pub fn save_file(path: String, content: String, state: State<'_, AppState>) -> Result<u64, String> {
    let raw = path.trim();
    if raw.is_empty() {
        return Err("No file path was supplied.".to_owned());
    }

    let target = std::fs::canonicalize(raw)
        .map_err(|_| "The file no longer exists on disk.".to_owned())?;
    let markdown = target
        .extension()
        .and_then(OsStr::to_str)
        .map(|extension| {
            matches!(
                extension.to_ascii_lowercase().as_str(),
                "md" | "markdown" | "mdown" | "mkd"
            )
        })
        .unwrap_or(false);
    if !target.is_file() || !markdown {
        return Err("Only existing Markdown files can be saved.".to_owned());
    }

    // Register the exact bytes before writing. The directory watcher consumes
    // one matching token when it sees the rename, so it never reloads over the
    // user's in-progress edits.
    let key = watch_key(raw);
    let hash = crate::session::hash_text(&content);
    state.suppress_write(&key, hash);
    if let Err(error) = crate::session::atomic_write(&target, &content) {
      consume_self_write(&state.self_writes(), &key, hash);
      return Err(error);
    }
    Ok(modified_millis(&target))
}

#[tauri::command]
pub fn load_session(app: AppHandle) -> crate::session::Session {
    crate::session::load(&app)
}

/// Explicit durability barrier used before the window is destroyed.
#[tauri::command]
pub fn save_session_state(app: AppHandle, session: crate::session::Session) -> Result<(), String> {
    crate::session::save(&app, session)
}

#[tauri::command]
pub fn write_draft(app: AppHandle, path: String, content: String) -> Result<(), String> {
    crate::session::write_draft(&app, &path, &content)
}

#[tauri::command]
pub fn read_draft(app: AppHandle, path: String) -> Option<String> {
    crate::session::read_draft(&app, &path)
}

#[tauri::command]
pub fn remove_draft(app: AppHandle, path: String) -> Result<(), String> {
    crate::session::remove_draft(&app, &path)
}

/// Lists Markdown files under a workspace folder as paths relative to that
/// folder. No file contents cross IPC, and the list is bounded so a huge
/// repository cannot inflate webview memory.
#[tauri::command]
pub fn list_markdown_files(root: String) -> Result<Vec<String>, String> {
    const MAX_FILES: usize = 3000;
    const SKIP_DIRS: [&str; 4] = ["node_modules", "target", "dist", ".git"];

    let root = PathBuf::from(root.trim());
    if !root.is_dir() {
        return Err("That folder no longer exists.".to_owned());
    }

    let mut stack = vec![root.clone()];
    let mut files: Vec<String> = Vec::new();

    while let Some(directory) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&directory) else {
            continue;
        };

        let mut children: Vec<PathBuf> = entries.filter_map(Result::ok).map(|entry| entry.path()).collect();
        children.sort();

        for path in children {
            let name = path.file_name().and_then(OsStr::to_str).unwrap_or("");
            if name.starts_with('.') || SKIP_DIRS.contains(&name) {
                continue;
            }

            if path.is_dir() {
                stack.push(path);
                continue;
            }

            let is_markdown = path
                .extension()
                .and_then(OsStr::to_str)
                .map(|ext| {
                    matches!(
                        ext.to_ascii_lowercase().as_str(),
                        "md" | "markdown" | "mdown" | "mkd"
                    )
                })
                .unwrap_or(false);

            if is_markdown && let Ok(relative) = path.strip_prefix(&root) {
                files.push(relative.to_string_lossy().replace('\\', "/"));
                if files.len() >= MAX_FILES {
                    return Ok(files);
                }
            }
        }
    }

    files.sort();
    files.dedup();
    Ok(files)
}
