mod commands;
mod open_files;
mod session;
mod settings;
mod state;
mod watcher;

#[cfg(any(target_os = "macos", target_os = "ios", target_os = "android"))]
use tauri::RunEvent;
use tauri::Manager;

use crate::state::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    // Must be registered before every other plugin so a second instance is
    // intercepted early and its file arguments are forwarded to this one.
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            open_files::handle_args(app, args);

            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_focus();
            }
        }));
    }

    builder
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            commands::take_pending_files,
            commands::read_file,
            commands::watch_file,
            commands::unwatch_file,
            commands::resolve_image_path,
            commands::load_settings,
            commands::save_settings,
            commands::list_markdown_files,
            commands::save_file,
            commands::load_session,
            commands::save_session_state,
            commands::write_draft,
            commands::read_draft,
            commands::remove_draft,
        ])
        .setup(|app| {
            // Cold start on Windows/Linux: the OS passes the .md path as argv[1].
            open_files::handle_args(app.handle(), std::env::args());
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Waraq failed to build its context")
        .run(|app, event| {
            #[cfg(any(target_os = "macos", target_os = "ios", target_os = "android"))]
            if let RunEvent::Opened { urls } = event {
                open_files::handle_urls(app, urls);
            }

            #[cfg(not(any(target_os = "macos", target_os = "ios", target_os = "android")))]
            let _ = (app, event);
        });
}
