use std::collections::HashMap;
use std::path::Path;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::UNIX_EPOCH;

use notify::RecommendedWatcher;
use serde::Serialize;

/// Payload of the `reader-open-file` event.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileOpened {
    pub path: String,
}

/// Payload returned by `read_file` and emitted by `reader-file-changed`.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileContent {
    pub path: String,
    pub content: String,
    pub modified_at: u64,
}

/// A poisoned mutex must never be able to bring the whole reader down.
pub(crate) fn safe_lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Case-insensitive key: Windows paths are case-insensitive and we use the
/// same key to avoid stacking duplicate native watchers on one file.
pub fn watch_key(path: &str) -> String {
    path.trim().to_lowercase()
}

pub fn modified_millis(path: &Path) -> u64 {
    std::fs::metadata(path)
        .and_then(|meta| meta.modified())
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

/// Shared, cheaply clonable registry of writes performed by this application.
/// A watcher thread needs to consult it without borrowing the whole AppState.
pub type SelfWrites = Arc<Mutex<HashMap<String, Vec<u64>>>>;

/// Content hashes produced by our own atomic saves, waiting to be observed by
/// their matching watcher event. Bounded so stale tokens cannot accumulate.
pub fn consume_self_write(writes: &SelfWrites, key: &str, hash: u64) -> bool {
    let mut registry = safe_lock(writes);
    let Some(hashes) = registry.get_mut(key) else {
        return false;
    };
    let Some(index) = hashes.iter().position(|value| *value == hash) else {
        return false;
    };
    hashes.remove(index);
    if hashes.is_empty() {
        registry.remove(key);
    }
    true
}

#[derive(Default)]
pub struct AppState {
    /// Files delivered before the webview registered its listeners.
    pending: Mutex<Vec<String>>,
    watchers: Mutex<HashMap<String, RecommendedWatcher>>,
    self_writes: SelfWrites,
}

impl AppState {
    pub fn queue(&self, paths: impl IntoIterator<Item = String>) {
        let mut pending = safe_lock(&self.pending);
        for path in paths {
            if !pending.contains(&path) {
                pending.push(path);
            }
        }
    }

    pub fn take_pending(&self) -> Vec<String> {
        std::mem::take(&mut *safe_lock(&self.pending))
    }

    pub fn put_watcher(&self, key: String, watcher: RecommendedWatcher) {
        // Replacing the old entry drops it, which stops the previous watch.
        safe_lock(&self.watchers).insert(key, watcher);
    }

    pub fn remove_watcher(&self, key: &str) {
        safe_lock(&self.watchers).remove(key);
    }

    pub fn self_writes(&self) -> SelfWrites {
        Arc::clone(&self.self_writes)
    }

    /// Called immediately BEFORE an atomic save. The debounced watcher will
    /// later observe the same bytes; the matching hash lets it ignore its own
    /// application's write instead of reloading over the user's typing.
    pub fn suppress_write(&self, key: &str, hash: u64) {
        let mut registry = safe_lock(&self.self_writes);
        let hashes = registry.entry(key.to_owned()).or_default();
        hashes.push(hash);
        if hashes.len() > 8 {
            hashes.remove(0);
        }
    }
}
