use std::collections::hash_map::DefaultHasher;
use std::fs::{self, File, OpenOptions};
use std::hash::{Hash, Hasher};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

/// One restored tab. Scroll is stored as an integer so JSON stays small.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionTab {
    pub path: String,
    pub scroll: u64,
    pub dirty: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub tabs: Vec<SessionTab>,
    pub active_path: String,
}

impl Session {
    /// Hand-edited session.json must never be able to reopen hundreds of files.
    pub fn sanitized(mut self) -> Self {
        let mut seen = std::collections::HashSet::new();
        self.tabs.retain(|tab| {
            !tab.path.trim().is_empty() && seen.insert(tab.path.clone())
        });
        self.tabs.truncate(12);
        if !self.tabs.iter().any(|tab| tab.path == self.active_path) {
            self.active_path = self.tabs.first().map(|tab| tab.path.clone()).unwrap_or_default();
        }
        self
    }
}

fn config_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map_err(|error| format!("Could not resolve config directory: {error}"))
}

fn session_file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(config_dir(app)?.join("session.json"))
}

fn drafts_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(config_dir(app)?.join("drafts"))
}

/// Drafts are keyed by a hash of the full path: no path leakage in filenames,
/// and every OS-specific character is safe.
fn draft_file(app: &AppHandle, path: &str) -> Result<PathBuf, String> {
    Ok(drafts_dir(app)?.join(format!("{:016x}.md", hash_text(path.trim()))))
}

pub fn hash_text(text: &str) -> u64 {
    let mut hasher = DefaultHasher::new();
    text.hash(&mut hasher);
    hasher.finish()
}

/// Durable write: temp file in the SAME directory, fsync the data, atomic
/// rename, then fsync the directory entry. A power cut can therefore leave
/// either the old file or the complete new file — never a truncated one.
pub fn atomic_write(path: &Path, content: &str) -> Result<(), String> {
    let parent = path.parent().ok_or_else(|| "Path has no parent directory.".to_owned())?;
    fs::create_dir_all(parent).map_err(|error| format!("Could not create directory: {error}"))?;

    let name = path
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| "Path has no file name.".to_owned())?;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let temporary = parent.join(format!("{name}.{}.{}.tmp", std::process::id(), stamp));

    {
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .map_err(|error| format!("Could not create temporary file: {error}"))?;
        file.write_all(content.as_bytes())
            .map_err(|error| format!("Could not write temporary file: {error}"))?;
        file.sync_all()
            .map_err(|error| format!("Could not flush temporary file: {error}"))?;
    }

    match fs::rename(&temporary, path) {
        Ok(()) => {}
        // Windows can refuse a rename over an open target; retry after removal.
        Err(_) if path.exists() => {
            if let Err(error) = fs::remove_file(path) {
                let _ = fs::remove_file(&temporary);
                return Err(format!("Could not replace file: {error}"));
            }
            if let Err(error) = fs::rename(&temporary, path) {
                let _ = fs::remove_file(&temporary);
                return Err(format!("Could not finalize file: {error}"));
            }
        }
        Err(error) => {
            let _ = fs::remove_file(&temporary);
            return Err(format!("Could not finalize file: {error}"));
        }
    }

    // Directory fsync is best-effort: some filesystems refuse it, but the
    // rename above already guarantees readers never see a half-written file.
    if let Ok(directory) = File::open(parent) {
        let _ = directory.sync_all();
    }
    Ok(())
}

/// A missing or hand-corrupted session must never block startup; an empty
/// session is safer than a reader that cannot open, and `sanitized()` caps it.
pub fn load(app: &AppHandle) -> Session {
    let Ok(path) = session_file(app) else {
        return Session::default();
    };
    match fs::read_to_string(path) {
        Ok(text) => serde_json::from_str::<Session>(&text)
            .unwrap_or_default()
            .sanitized(),
        Err(_) => Session::default(),
    }
}

pub fn save(app: &AppHandle, session: Session) -> Result<(), String> {
    let path = session_file(app)?;
    let clean = session.sanitized();
    let text = serde_json::to_string_pretty(&clean)
        .map_err(|error| format!("Could not serialize session: {error}"))?;
    atomic_write(&path, &text)?;

    // Drafts of closed tabs are no longer needed.
    let active: Vec<String> = clean.tabs.into_iter().map(|tab| tab.path).collect();
    let Ok(directory) = fs::read_dir(drafts_dir(app)?) else {
        return Ok(());
    };
    for entry in directory.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        let still_open = active.iter().any(|path| name == format!("{:016x}.md", hash_text(path)));
        if !still_open {
            let _ = fs::remove_file(entry.path());
        }
    }
    Ok(())
}

pub fn write_draft(app: &AppHandle, path: &str, content: &str) -> Result<(), String> {
    atomic_write(&draft_file(app, path)?, content)
}

pub fn read_draft(app: &AppHandle, path: &str) -> Option<String> {
    fs::read_to_string(draft_file(app, path).ok()?).ok()
}

pub fn remove_draft(app: &AppHandle, path: &str) -> Result<(), String> {
    let path = draft_file(app, path)?;
    if path.exists() {
        fs::remove_file(path).map_err(|error| format!("Could not remove draft: {error}"))?;
    }
    Ok(())
}
