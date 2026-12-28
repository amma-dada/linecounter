use std::path::Path;
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

use crate::counter::{
    count_file_lines, count_text_lines, inspect_binary_file, scan_directory_tree_with_ignored_dirs,
    BinaryInspection, DirectorySummary, FileStats,
};

#[tauri::command]
pub async fn count_path(
    path: String,
    include_trailing_empty: Option<bool>,
    treat_whitespace_as_empty: Option<bool>,
) -> Result<FileStats, String> {
    tokio::task::spawn_blocking(move || {
        let p = Path::new(&path);
        if !p.exists() {
            return Err(format!("File does not exist: {}", path));
        }
        if p.is_dir() {
            return Err(format!("Target is a directory, not a file: {}", path));
        }
        count_file_lines(
            p,
            None,
            include_trailing_empty.unwrap_or(false),
            treat_whitespace_as_empty.unwrap_or(true),
            true,
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn count_text(
    text: String,
    filename: Option<String>,
    include_trailing_empty: Option<bool>,
    treat_whitespace_as_empty: Option<bool>,
) -> FileStats {
    let fname = filename.unwrap_or_else(|| "Pasted Text".to_string());
    count_text_lines(
        &text,
        &fname,
        include_trailing_empty.unwrap_or(false),
        treat_whitespace_as_empty.unwrap_or(true),
        true,
    )
}

#[tauri::command]
pub async fn scan_directory(
    path: String,
    recursive: Option<bool>,
    include_trailing_empty: Option<bool>,
    treat_whitespace_as_empty: Option<bool>,
    custom_ignores: Option<Vec<String>>,
    ignored_dirs: Option<Vec<String>>,
    skip_binaries: Option<bool>,
) -> Result<DirectorySummary, String> {
    tokio::task::spawn_blocking(move || {
        let p = Path::new(&path);
        let ignores = custom_ignores.unwrap_or_default();
        scan_directory_tree_with_ignored_dirs(
            p,
            recursive.unwrap_or(true),
            include_trailing_empty.unwrap_or(false),
            treat_whitespace_as_empty.unwrap_or(true),
            &ignores,
            ignored_dirs.as_deref(),
            skip_binaries.unwrap_or(false),
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn batch_scan_paths(
    paths: Vec<String>,
    include_trailing_empty: Option<bool>,
    treat_whitespace_as_empty: Option<bool>,
) -> Vec<FileStats> {
    tokio::task::spawn_blocking(move || {
        use rayon::prelude::*;
        let trail = include_trailing_empty.unwrap_or(false);
        let ws = treat_whitespace_as_empty.unwrap_or(true);

        paths
            .par_iter()
            .filter_map(|p_str| {
                let p = Path::new(p_str);
                if p.is_file() {
                    count_file_lines(p, None, trail, ws, false).ok()
                } else {
                    None
                }
            })
            .collect()
    })
    .await
    .unwrap_or_default()
}

#[tauri::command]
pub fn inspect_path(path: String) -> String {
    let p = Path::new(&path);
    if p.is_dir() {
        "directory".to_string()
    } else if p.is_file() {
        "file".to_string()
    } else {
        "unknown".to_string()
    }
}

#[tauri::command]
pub fn get_startup_paths() -> Vec<String> {
    std::env::args()
        .skip(1)
        .filter(|arg| !arg.starts_with('-'))
        .filter(|arg| Path::new(arg).exists())
        .collect()
}

#[tauri::command]
pub fn open_external_url(app: AppHandle, url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("https://")
        || trimmed.starts_with("http://")
        || trimmed.starts_with("mailto:"))
    {
        return Err("Unsupported URL scheme".to_string());
    }
    app.opener()
        .open_url(trimmed, None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn choose_file_dialog(app: AppHandle) -> Option<String> {
    tokio::task::spawn_blocking(move || {
        app.dialog().file().blocking_pick_file().map(|f| f.to_string())
    })
    .await
    .ok()
    .flatten()
}

#[tauri::command]
pub async fn choose_folder_dialog(app: AppHandle) -> Option<String> {
    tokio::task::spawn_blocking(move || {
        app.dialog().file().blocking_pick_folder().map(|f| f.to_string())
    })
    .await
    .ok()
    .flatten()
}

#[tauri::command]
pub async fn choose_files_dialog(app: AppHandle) -> Vec<String> {
    tokio::task::spawn_blocking(move || {
        app.dialog()
            .file()
            .blocking_pick_files()
            .unwrap_or_default()
            .into_iter()
            .map(|f| f.to_string())
            .collect()
    })
    .await
    .unwrap_or_default()
}

#[tauri::command]
pub async fn save_file_content(path: String, content: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let p = Path::new(&path);
        if p.is_dir() {
            return Err("Cannot save to a directory path".to_string());
        }
        std::fs::write(p, content.as_bytes()).map_err(|e| format!("Failed to save file: {}", e))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn save_text_file_dialog(
    app: AppHandle,
    default_name: String,
    filter_name: String,
    extensions: Vec<String>,
    content: String,
) -> Result<Option<String>, String> {
    tokio::task::spawn_blocking(move || {
        let ext_refs: Vec<&str> = extensions.iter().map(|s| s.as_str()).collect();
        let mut builder = app.dialog().file().set_file_name(&default_name);
        if !ext_refs.is_empty() {
            builder = builder.add_filter(&filter_name, &ext_refs);
        }
        match builder.blocking_save_file() {
            Some(file_path) => {
                let path_buf = file_path
                    .into_path()
                    .map_err(|e| format!("Invalid save path: {}", e))?;
                std::fs::write(&path_buf, content.as_bytes())
                    .map_err(|e| format!("Failed to save file: {}", e))?;
                Ok(Some(path_buf.to_string_lossy().to_string()))
            }
            None => Ok(None),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn get_file_mtime(path: String) -> Option<(u64, u64)> {
    let meta = std::fs::metadata(Path::new(&path)).ok()?;
    let modified = meta.modified().ok()?;
    let ms = modified
        .duration_since(std::time::UNIX_EPOCH)
        .ok()?
        .as_millis() as u64;
    Some((ms, meta.len()))
}

#[tauri::command]
pub async fn inspect_binary(path: String) -> Result<BinaryInspection, String> {
    tokio::task::spawn_blocking(move || {
        let p = Path::new(&path);
        if !p.exists() {
            return Err(format!("File does not exist: {}", path));
        }
        if p.is_dir() {
            return Err(format!("Target is a directory, not a file: {}", path));
        }
        inspect_binary_file(p)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn show_main_window(window: tauri::Window) {
    let _ = window.show();
    let _ = window.set_focus();
}
