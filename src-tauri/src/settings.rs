use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

/// The persisted reader control center. Field names are camelCase on the wire
/// so the TypeScript model can be used verbatim without an adapter layer.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReaderSettings {
    pub font_size: u32,
    pub arabic_font: String,
    pub latin_font: String,
    pub column_width: u32,
    pub line_height: f64,
    pub theme: String,
    pub dir_mode: String,
    pub language: String,
    pub show_toc: bool,
    pub folder_sidebar: bool,
    /// Optional plugin switches. `default` keeps older settings.json files
    /// valid: a reader never gains an editor by upgrading.
    #[serde(default)]
    pub quick_edit_enabled: bool,
    #[serde(default)]
    pub quick_edit_auto_save: bool,
}

impl Default for ReaderSettings {
    fn default() -> Self {
        Self {
            font_size: 17,
            arabic_font: "plex".to_owned(),
            latin_font: "inter".to_owned(),
            column_width: 72,
            line_height: 1.75,
            theme: "paper".to_owned(),
            dir_mode: "auto".to_owned(),
            language: "en".to_owned(),
            show_toc: true,
            folder_sidebar: false,
            quick_edit_enabled: false,
            quick_edit_auto_save: false,
        }
    }
}

impl ReaderSettings {
    /// IPC payloads are untrusted. Clamp every numeric value and whitelist
    /// every enum so a hand-edited settings.json can never break the reader.
    pub fn sanitized(mut self) -> Self {
        self.font_size = self.font_size.clamp(13, 24);
        self.column_width = self.column_width.clamp(52, 100);

        if self.line_height.is_finite() {
            self.line_height = self.line_height.clamp(1.3, 2.3);
        } else {
            self.line_height = 1.75;
        }

        if !["plex", "naskh", "system"].contains(&self.arabic_font.as_str()) {
            self.arabic_font = "plex".to_owned();
        }
        if !["inter", "serif", "system"].contains(&self.latin_font.as_str()) {
            self.latin_font = "inter".to_owned();
        }
        if !["paper", "light", "dark"].contains(&self.theme.as_str()) {
            self.theme = "paper".to_owned();
        }
        if !["auto", "ltr", "rtl"].contains(&self.dir_mode.as_str()) {
            self.dir_mode = "auto".to_owned();
        }
        if !["en", "ar"].contains(&self.language.as_str()) {
            self.language = "en".to_owned();
        }

        self
    }
}

fn settings_file(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|dir| dir.join("settings.json"))
        .map_err(|error| format!("Could not resolve config directory: {error}"))
}

/// Settings are advisory: a broken file falls back to defaults so the reader
/// still opens before the user has a chance to correct it.
pub fn load(app: &AppHandle) -> ReaderSettings {
    let Ok(path) = settings_file(app) else {
        return ReaderSettings::default();
    };

    match std::fs::read_to_string(path) {
        Ok(text) => serde_json::from_str::<ReaderSettings>(&text)
            .unwrap_or_default()
            .sanitized(),
        Err(_) => ReaderSettings::default(),
    }
}

/// Writes through the shared durable writer (temp file + fsync + rename), so
/// a crash can never leave a half-written settings.json behind.
pub fn save(app: &AppHandle, settings: ReaderSettings) -> Result<(), String> {
    let path = settings_file(app)?;
    let json = serde_json::to_string_pretty(&settings.sanitized())
        .map_err(|error| format!("Could not serialize settings: {error}"))?;
    crate::session::atomic_write(&path, &json)
}
