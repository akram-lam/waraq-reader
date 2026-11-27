use std::path::{Path, PathBuf};

use tauri::{AppHandle, Emitter, Manager, Url};

use crate::state::{AppState, FileOpened};

pub const EVENT_OPEN_FILE: &str = "reader-open-file";

const MARKDOWN_EXTENSIONS: [&str; 4] = ["md", "markdown", "mdown", "mkd"];

/// Both the cold-start argv and the single-instance callback include the
/// executable path as the first element, so it is always skipped. The
/// extension filter additionally guarantees we never open the app binary
/// as a document.
pub fn handle_args(app: &AppHandle, args: impl IntoIterator<Item = String>) {
    let paths: Vec<PathBuf> = args
        .into_iter()
        .skip(1)
        .filter_map(path_from_arg)
        .collect();

    publish(app, paths);
}

/// macOS / mobile deliver file URLs through `RunEvent::Opened`.
#[allow(dead_code)] // only called on macOS / mobile
pub fn handle_urls(app: &AppHandle, urls: Vec<Url>) {
    let paths: Vec<PathBuf> = urls
        .into_iter()
        .filter_map(|url| url.to_file_path().ok())
        .filter_map(valid_markdown_file)
        .collect();

    publish(app, paths);
}

fn path_from_arg(arg: String) -> Option<PathBuf> {
    let raw = arg.trim().trim_matches('"').trim_matches('\'');
    if raw.is_empty() {
        return None;
    }

    let path = if raw.contains("://") {
        Url::parse(raw).ok()?.to_file_path().ok()?
    } else {
        PathBuf::from(raw)
    };

    valid_markdown_file(path)
}

fn valid_markdown_file(path: PathBuf) -> Option<PathBuf> {
    let path = if path.is_absolute() {
        path
    } else {
        std::env::current_dir().ok()?.join(path)
    };

    // canonicalize also normalizes `..` and symlinks; keep the original on
    // failure (e.g. a file that is being replaced while we read it).
    let path = path.canonicalize().unwrap_or(path);

    if !path.is_file() {
        return None;
    }

    let extension = path.extension()?.to_str()?.to_ascii_lowercase();
    if MARKDOWN_EXTENSIONS.contains(&extension.as_str()) {
        Some(path)
    } else {
        None
    }
}

/// Windows canonicalization adds the `\\?\` verbatim prefix; strip it so the
/// tab title and any displayed path stay clean.
fn display_path(path: &Path) -> String {
    let text = path.to_string_lossy().into_owned();
    text.strip_prefix(r"\\?\").unwrap_or(&text).to_owned()
}

fn publish(app: &AppHandle, paths: Vec<PathBuf>) {
    if paths.is_empty() {
        return;
    }

    let display_paths: Vec<String> = paths.iter().map(|path| display_path(path)).collect();

    // A file can arrive before React mounts. Keep it until the frontend asks.
    if let Some(state) = app.try_state::<AppState>() {
        state.queue(display_paths.iter().cloned());
    }

    for path in display_paths {
        let _ = app.emit(EVENT_OPEN_FILE, FileOpened { path });
    }
}
