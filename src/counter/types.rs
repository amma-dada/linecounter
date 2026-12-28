use serde::{Deserialize, Serialize};

pub const MAX_PREVIEW_LINES: usize = 200_000;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LinePreview(pub usize, pub String, pub String);

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LanguageStats {
    pub language: String,
    pub files: usize,
    pub total_lines: usize,
    pub code_lines: usize,
    pub comment_lines: usize,
    pub empty_lines: usize,
    pub size_bytes: u64,
    pub pct: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileStats {
    pub filename: String,
    pub rel_path: String,
    pub abs_path: String,
    pub path: String,
    #[serde(default)]
    pub language: String,
    pub total_lines: usize,
    pub empty_lines: usize,
    pub content_lines: usize,
    #[serde(default)]
    pub code_lines: usize,
    #[serde(default)]
    pub comment_lines: usize,
    pub pure_empty_lines: usize,
    pub whitespace_only_lines: usize,
    pub empty_pct: f64,
    pub content_pct: f64,
    pub max_line_len: usize,
    pub max_line_num: usize,
    pub avg_line_len: f64,
    pub char_count: usize,
    pub word_count: usize,
    pub file_size_bytes: u64,
    pub file_size_formatted: String,
    pub ends_with_newline: bool,
    pub detected_newline: String,
    pub is_binary: bool,
    pub preview_lines: Vec<LinePreview>,
    pub preview_truncated: bool,
    pub total_preview_count: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DirectorySummary {
    pub target_directory: String,
    pub total_files: usize,
    pub total_lines: usize,
    pub total_empty_lines: usize,
    pub total_content_lines: usize,
    #[serde(default)]
    pub total_code_lines: usize,
    #[serde(default)]
    pub total_comment_lines: usize,
    pub total_pure_empty_lines: usize,
    pub total_whitespace_only_lines: usize,
    pub overall_empty_pct: f64,
    pub overall_content_pct: f64,
    pub total_size_bytes: u64,
    pub total_size_formatted: String,
    pub total_empty: usize,
    pub total_content: usize,
    #[serde(default)]
    pub total_words: usize,
    #[serde(default)]
    pub total_chars: usize,
    #[serde(default)]
    pub language_breakdown: Vec<LanguageStats>,
    pub files: Vec<FileStats>,
}

pub fn format_file_size(bytes: u64) -> String {
    if bytes == 0 {
        return "0 B".to_string();
    }
    const UNITS: &[&str] = &["B", "KB", "MB", "GB", "TB"];
    let mut size = bytes as f64;
    let mut unit_idx = 0;
    while size >= 1024.0 && unit_idx < UNITS.len() - 1 {
        size /= 1024.0;
        unit_idx += 1;
    }
    if unit_idx == 0 {
        format!("{} B", bytes)
    } else {
        format!("{:.1} {}", size, UNITS[unit_idx])
    }
}


#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HexRow {
    pub offset: String,
    pub hex: String,
    pub ascii: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BinaryInspection {
    pub filename: String,
    pub media_kind: String,
    pub mime_type: String,
    pub format_label: String,
    pub file_size_bytes: u64,
    pub file_size_formatted: String,
    pub magic_hex: String,
    pub sha256: String,
    pub entropy: f64,
    pub metadata: Vec<(String, String)>,
    pub preview_base64: Option<String>,
    pub preview_too_large: bool,
    pub hex_rows: Vec<HexRow>,
    pub strings: Vec<String>,
}

