use rayon::prelude::*;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

use super::engine::{count_file_lines, round_one_decimal};
use super::types::{format_file_size, DirectorySummary, FileStats, LanguageStats};

pub const DEFAULT_IGNORED_DIRS: &[&str] = &[
    ".git",
    ".svn",
    ".hg",
    "node_modules",
    "target",
    "build",
    "dist",
    ".next",
    ".nuxt",
    ".venv",
    "venv",
    "__pycache__",
    ".mypy_cache",
    ".pytest_cache",
    ".idea",
    ".vscode",
    ".tox",
    ".cache",
];

fn compute_rel_path(path: &Path, dir_path: &Path, base_canonical: &Path) -> String {
    let rel_opt = path
        .strip_prefix(dir_path)
        .ok()
        .map(|p| p.to_path_buf())
        .or_else(|| {
            path.canonicalize()
                .ok()
                .and_then(|c| c.strip_prefix(base_canonical).ok().map(|p| p.to_path_buf()))
        });

    let raw = rel_opt
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_else(|| {
            path.file_name()
                .map(|f| f.to_string_lossy().to_string())
                .unwrap_or_default()
        });

    // Normalize path separators for consistent UI display and CSV/Markdown exports
    raw.replace('\\', "/")
}

fn matches_custom_ignore(name: &str, rel_or_name: &str, patterns: &[String]) -> bool {
    if patterns.is_empty() {
        return false;
    }
    let name_lower = name.to_lowercase();
    let rel_lower = rel_or_name.replace('\\', "/").to_lowercase();
    for raw in patterns {
        let pat = raw.trim().replace('\\', "/").to_lowercase();
        if pat.is_empty() {
            continue;
        }
        if let Some(suffix) = pat.strip_prefix('*') {
            if !suffix.is_empty() && (name_lower.ends_with(suffix) || rel_lower.ends_with(suffix)) {
                return true;
            }
        } else if let Some(prefix) = pat.strip_suffix('*') {
            if !prefix.is_empty() && (name_lower.starts_with(prefix) || rel_lower.starts_with(prefix)) {
                return true;
            }
        } else if name_lower == pat || rel_lower == pat || rel_lower.split('/').any(|seg| seg == pat) {
            return true;
        }
    }
    false
}

#[allow(dead_code)]
pub fn scan_directory_tree(
    dir_path: &Path,
    recursive: bool,
    include_trailing_empty: bool,
    treat_whitespace_as_empty: bool,
) -> Result<DirectorySummary, String> {
    scan_directory_tree_with_options(
        dir_path,
        recursive,
        include_trailing_empty,
        treat_whitespace_as_empty,
        &[],
        false,
    )
}

pub fn scan_directory_tree_with_options(
    dir_path: &Path,
    recursive: bool,
    include_trailing_empty: bool,
    treat_whitespace_as_empty: bool,
    custom_ignores: &[String],
    skip_binaries: bool,
) -> Result<DirectorySummary, String> {
    scan_directory_tree_with_ignored_dirs(
        dir_path,
        recursive,
        include_trailing_empty,
        treat_whitespace_as_empty,
        custom_ignores,
        None,
        skip_binaries,
    )
}

pub fn scan_directory_tree_with_ignored_dirs(
    dir_path: &Path,
    recursive: bool,
    include_trailing_empty: bool,
    treat_whitespace_as_empty: bool,
    custom_ignores: &[String],
    ignored_dirs: Option<&[String]>,
    skip_binaries: bool,
) -> Result<DirectorySummary, String> {
    if !dir_path.exists() {
        return Err(format!("Directory does not exist: {}", dir_path.display()));
    }
    if !dir_path.is_dir() {
        return Err(format!("Path is not a directory: {}", dir_path.display()));
    }

    let skip_dirs: HashSet<String> = match ignored_dirs {
        Some(dirs) => dirs
            .iter()
            .map(|s| s.trim().trim_matches(|c| c == '/' || c == '\\').to_string())
            .filter(|s| !s.is_empty())
            .collect(),
        None => DEFAULT_IGNORED_DIRS.iter().map(|s| (*s).to_string()).collect(),
    };

    let normalized_ignores: Vec<String> = custom_ignores
        .iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();

    let mut walker = WalkDir::new(dir_path);
    if !recursive {
        walker = walker.max_depth(1);
    }

    let entries: Vec<PathBuf> = walker
        .into_iter()
        .filter_entry(|e| {
            // Never skip the user-selected root directory itself even if named e.g. "build" or "dist"
            if e.depth() == 0 {
                return true;
            }
            let name = e.file_name().to_string_lossy();
            if e.file_type().is_dir() && skip_dirs.contains(name.as_ref()) {
                return false;
            }
            if !normalized_ignores.is_empty() {
                let rel = e
                    .path()
                    .strip_prefix(dir_path)
                    .map(|p| p.to_string_lossy().to_string())
                    .unwrap_or_else(|_| name.to_string());
                if matches_custom_ignore(name.as_ref(), &rel, &normalized_ignores) {
                    return false;
                }
            }
            true
        })
        .filter_map(|e| e.ok())
        .filter(|e| e.file_type().is_file())
        .map(|e| e.into_path())
        .collect();

    let base_canonical = dir_path.canonicalize().unwrap_or_else(|_| dir_path.to_path_buf());

    // Process files concurrently with Rayon (no preview allocation for bulk speed)
    let mut files: Vec<FileStats> = entries
        .par_iter()
        .filter_map(|path| {
            let rel = compute_rel_path(path, dir_path, &base_canonical);
            let stats = count_file_lines(
                path,
                Some(&rel),
                include_trailing_empty,
                treat_whitespace_as_empty,
                false,
            )
            .ok()?;
            if skip_binaries && stats.is_binary {
                None
            } else {
                Some(stats)
            }
        })
        .collect();

    files.sort_by(|a, b| a.rel_path.cmp(&b.rel_path));

    let total_files = files.len();
    let mut total_lines = 0;
    let mut total_empty_lines = 0;
    let mut total_code_lines = 0;
    let mut total_comment_lines = 0;
    let mut total_pure_empty_lines = 0;
    let mut total_whitespace_only_lines = 0;
    let mut total_size_bytes = 0;
    let mut total_words = 0;
    let mut total_chars = 0;
    let mut lang_map: HashMap<String, LanguageStats> = HashMap::new();

    for f in &files {
        total_lines += f.total_lines;
        total_empty_lines += f.empty_lines;
        total_code_lines += f.code_lines;
        total_comment_lines += f.comment_lines;
        total_pure_empty_lines += f.pure_empty_lines;
        total_whitespace_only_lines += f.whitespace_only_lines;
        total_size_bytes += f.file_size_bytes;
        total_words += f.word_count;
        total_chars += f.char_count;

        if !f.is_binary {
            let entry = lang_map
                .entry(f.language.clone())
                .or_insert_with(|| LanguageStats {
                    language: f.language.clone(),
                    files: 0,
                    total_lines: 0,
                    code_lines: 0,
                    comment_lines: 0,
                    empty_lines: 0,
                    size_bytes: 0,
                    pct: 0.0,
                });
            entry.files += 1;
            entry.total_lines += f.total_lines;
            entry.code_lines += f.code_lines;
            entry.comment_lines += f.comment_lines;
            entry.empty_lines += f.empty_lines;
            entry.size_bytes += f.file_size_bytes;
        }
    }

    let mut language_breakdown: Vec<LanguageStats> = lang_map.into_values().collect();
    for item in &mut language_breakdown {
        item.pct = if total_lines > 0 {
            round_one_decimal((item.total_lines as f64 / total_lines as f64) * 100.0)
        } else {
            0.0
        };
    }
    language_breakdown.sort_by(|a, b| {
        b.total_lines
            .cmp(&a.total_lines)
            .then_with(|| b.files.cmp(&a.files))
            .then_with(|| a.language.cmp(&b.language))
    });

    let total_content_lines = total_lines.saturating_sub(total_empty_lines);
    let overall_empty_pct = if total_lines > 0 {
        round_one_decimal((total_empty_lines as f64 / total_lines as f64) * 100.0)
    } else {
        0.0
    };
    let overall_content_pct = if total_lines > 0 {
        round_one_decimal((total_content_lines as f64 / total_lines as f64) * 100.0)
    } else {
        0.0
    };

    Ok(DirectorySummary {
        target_directory: dir_path.to_string_lossy().to_string(),
        total_files,
        total_lines,
        total_empty_lines,
        total_content_lines,
        total_code_lines,
        total_comment_lines,
        total_pure_empty_lines,
        total_whitespace_only_lines,
        overall_empty_pct,
        overall_content_pct,
        total_size_bytes,
        total_size_formatted: format_file_size(total_size_bytes),
        total_empty: total_empty_lines,
        total_content: total_content_lines,
        total_words,
        total_chars,
        language_breakdown,
        files,
    })
}

// ==================== BINARY, MEDIA & METADATA INSPECTOR ====================

