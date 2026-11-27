use std::ffi::OsString;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use notify::{Event, RecommendedWatcher, RecursiveMode, Watcher};
use tauri::{AppHandle, Emitter, State};

use crate::state::{
    consume_self_write, modified_millis, safe_lock, watch_key, AppState, FileContent, SelfWrites,
};

pub const EVENT_FILE_CHANGED: &str = "reader-file-changed";
const DEBOUNCE_MS: u64 = 140;

/// Watches the *parent directory*, not the file itself: most editors
/// (Obsidian included) save by writing a temp file and replacing the original,
/// which changes the inode and would silently kill a direct file watch.
pub fn start(app: AppHandle, path: String, state: State<'_, AppState>) -> Result<(), String> {
    let target = PathBuf::from(path.trim());
    if !target.is_file() {
        return Err("Cannot watch a missing file.".to_owned());
    }

    let parent = target
        .parent()
        .ok_or_else(|| "The file has no parent directory.".to_owned())?
        .to_path_buf();
    let file_name: OsString = target
        .file_name()
        .ok_or_else(|| "The file has no name.".to_owned())?
        .to_os_string();

    let last_content = Arc::new(Mutex::new(String::new()));
    let cb_last = Arc::clone(&last_content);
    let cb_target = target.clone();
    let cb_app = app.clone();
    let cb_path = path.clone();
    let cb_self_writes: SelfWrites = state.self_writes();
    let cb_key = watch_key(&path);

    let mut watcher: RecommendedWatcher = notify::recommended_watcher(move |result: notify::Result<Event>| {
        let event = match result {
            Ok(event) => event,
            Err(_) => return,
        };

        let is_target = event
            .paths
            .iter()
            .any(|candidate| candidate.file_name() == Some(file_name.as_os_str()));
        if !is_target {
            return;
        }

        let previous = safe_lock(&cb_last).clone();
        let thread_last = Arc::clone(&cb_last);
        let thread_target = cb_target.clone();
        let thread_app = cb_app.clone();
        let thread_path = cb_path.clone();
        let thread_self_writes = Arc::clone(&cb_self_writes);
        let thread_key = cb_key.clone();

        // Coalesce the burst of events a single save produces. The content
        // comparison below removes any remaining duplicate notifications.
        thread::spawn(move || {
            thread::sleep(Duration::from_millis(DEBOUNCE_MS));

            let bytes = match std::fs::read(&thread_target) {
                Ok(bytes) => bytes,
                Err(_) => return, // deleted or temporarily locked: try again next event
            };
            let content = String::from_utf8_lossy(&bytes).into_owned();
            if content == previous {
                return;
            }

            // Ignore the watcher's own echo of an atomic save performed by the
            // quick-edit plugin. External edits still pass through normally.
            if consume_self_write(&thread_self_writes, &thread_key, crate::session::hash_text(&content)) {
                return;
            }

            *safe_lock(&thread_last) = content.clone();
            let payload = FileContent {
                path: thread_path,
                content,
                modified_at: modified_millis(&thread_target),
            };
            let _ = thread_app.emit(crate::watcher::EVENT_FILE_CHANGED, payload);
        });
    })
    .map_err(|error| format!("Could not create file watcher: {error}"))?;

    watcher
        .watch(&parent, RecursiveMode::NonRecursive)
        .map_err(|error| format!("Could not watch directory: {error}"))?;

    state.put_watcher(watch_key(&path), watcher);
    Ok(())
}
