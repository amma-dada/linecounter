// Prevents additional console window on Windows in release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[path = "../../src/counter/mod.rs"]
#[allow(dead_code, unused_imports)]
mod counter;
mod commands;
mod env;

use tauri::{Emitter, Manager};

fn main() {
    env::setup_environment();

    tauri::Builder::default()
        .setup(|app| {
            env::apply_linux_window_icon();

            if let Some(window) = app.get_webview_window("main") {
                if let Some(icon) = app.default_window_icon() {
                    let _ = window.set_icon(icon.clone());
                }
                let win_clone = window.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(600));
                    let _ = win_clone.show();
                });
            }
            Ok(())
        })
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::DragDrop(drag_event) = event {
                match drag_event {
                    tauri::DragDropEvent::Enter { .. } => {
                        let _ = window.emit("tauri-drag-enter", ());
                    }
                    tauri::DragDropEvent::Leave => {
                        let _ = window.emit("tauri-drag-leave", ());
                    }
                    tauri::DragDropEvent::Drop { paths, .. } => {
                        let string_paths: Vec<String> = paths
                            .iter()
                            .map(|p| p.to_string_lossy().to_string())
                            .collect();
                        let _ = window.emit("tauri-drag-leave", ());
                        let _ = window.emit("tauri-file-drop", string_paths);
                    }
                    _ => {}
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::show_main_window,
            commands::count_path,
            commands::count_text,
            commands::scan_directory,
            commands::batch_scan_paths,
            commands::inspect_path,
            commands::get_startup_paths,
            commands::open_external_url,
            commands::choose_file_dialog,
            commands::choose_folder_dialog,
            commands::choose_files_dialog,
            commands::save_file_content,
            commands::save_text_file_dialog,
            commands::get_file_mtime,
            commands::inspect_binary,
        ])
        .run(tauri::generate_context!())
        .expect("error while running LineCounter desktop application");
}
