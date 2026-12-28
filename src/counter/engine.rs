use std::fs;
use std::path::Path;

use super::languages::{
    detect_binary_label, detect_language, is_binary_buffer, is_binary_extension, CommentTracker,
};
use super::types::{format_file_size, FileStats, LinePreview, MAX_PREVIEW_LINES};

const UTF8_BOM: &[u8] = b"\xEF\xBB\xBF";

fn empty_stats(
    filename: String,
    rel_path: String,
    abs_path: String,
    file_size_bytes: u64,
    is_binary: bool,
    detected_newline: &str,
) -> FileStats {
    let language = if is_binary {
        let ext = Path::new(&filename)
            .extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_lowercase())
            .unwrap_or_default();
        detect_binary_label(&ext).to_string()
    } else {
        detect_language(&filename).to_string()
    };
    FileStats {
        filename,
        rel_path,
        abs_path: abs_path.clone(),
        path: abs_path,
        language,
        total_lines: 0,
        empty_lines: 0,
        content_lines: 0,
        code_lines: 0,
        comment_lines: 0,
        pure_empty_lines: 0,
        whitespace_only_lines: 0,
        empty_pct: 0.0,
        content_pct: 0.0,
        max_line_len: 0,
        max_line_num: 0,
        avg_line_len: 0.0,
        char_count: 0,
        word_count: 0,
        file_size_bytes,
        file_size_formatted: format_file_size(file_size_bytes),
        ends_with_newline: false,
        detected_newline: detected_newline.to_string(),
        is_binary,
        preview_lines: Vec::new(),
        preview_truncated: false,
        total_preview_count: 0,
        error: None,
    }
}

pub(crate) fn round_one_decimal(value: f64) -> f64 {
    (value * 10.0).round() / 10.0
}

fn classify_newline_format(crlf_count: usize, lf_count: usize, cr_count: usize) -> String {
    let kind_count = usize::from(crlf_count > 0) + usize::from(lf_count > 0) + usize::from(cr_count > 0);
    if kind_count == 0 {
        return "None".to_string();
    }
    let dominant = if crlf_count >= lf_count && crlf_count >= cr_count {
        "CRLF"
    } else if lf_count >= crlf_count && lf_count >= cr_count {
        "LF"
    } else {
        "CR"
    };
    if kind_count > 1 {
        format!("Mixed ({})", dominant)
    } else {
        match dominant {
            "CRLF" => "CRLF (Windows)".to_string(),
            "LF" => "LF (Unix/Mac)".to_string(),
            _ => "CR (Legacy Mac)".to_string(),
        }
    }
}

/// Core single-pass SIMD line counter operating directly on raw bytes.
fn count_bytes_impl(
    bytes: &[u8],
    filename: String,
    rel_path: String,
    abs_path: String,
    file_size_bytes: u64,
    include_trailing_empty: bool,
    treat_whitespace_as_empty: bool,
    with_preview: bool,
) -> FileStats {
    let scan_bytes = bytes.strip_prefix(UTF8_BOM).unwrap_or(bytes);
    if scan_bytes.is_empty() {
        return empty_stats(filename, rel_path, abs_path, file_size_bytes, false, "None");
    }

    let language = detect_language(&filename).to_string();
    let mut tracker = CommentTracker::new(&language);
    let ends_with_newline = scan_bytes.ends_with(b"\n") || scan_bytes.ends_with(b"\r");

    let mut total_lines: usize = 0;
    let mut pure_empty_lines: usize = 0;
    let mut whitespace_only_lines: usize = 0;
    let mut comment_lines: usize = 0;
    let mut max_line_len: usize = 0;
    let mut max_line_num: usize = 0;
    let mut word_count: usize = 0;
    let mut char_count: usize = 0;
    let mut preview_lines: Vec<LinePreview> = Vec::new();
    let mut preview_truncated = false;

    let mut process_line = |line_bytes: &[u8]| {
        total_lines += 1;
        let line_num = total_lines;
        let line = String::from_utf8_lossy(line_bytes);

        let line_len = line.chars().count();
        char_count += line_len;

        if line_len > max_line_len {
            max_line_len = line_len;
            max_line_num = line_num;
        }

        let is_empty = line.is_empty();
        let is_ws = if is_empty {
            false
        } else {
            let mut has_non_ws = false;
            let mut in_word = false;
            let mut words_on_line = 0usize;
            for ch in line.chars() {
                if ch.is_whitespace() {
                    in_word = false;
                } else {
                    has_non_ws = true;
                    if !in_word {
                        words_on_line += 1;
                        in_word = true;
                    }
                }
            }
            word_count += words_on_line;
            !has_non_ws
        };

        let is_classified_empty = is_empty || (is_ws && treat_whitespace_as_empty);
        let is_comment = if is_classified_empty || is_ws {
            false
        } else {
            tracker.classify_non_empty(&line)
        };

        if is_empty {
            pure_empty_lines += 1;
        } else if is_ws && treat_whitespace_as_empty {
            whitespace_only_lines += 1;
        } else if is_comment {
            comment_lines += 1;
        }

        if with_preview {
            if preview_lines.len() < MAX_PREVIEW_LINES {
                let line_type = if is_empty {
                    "empty"
                } else if is_ws && treat_whitespace_as_empty {
                    "whitespace"
                } else if is_comment {
                    "comment"
                } else {
                    "content"
                };
                preview_lines.push(LinePreview(
                    line_num,
                    line.into_owned(),
                    line_type.to_string(),
                ));
            } else {
                preview_truncated = true;
            }
        }
    };

    let mut pos: usize = 0;
    let mut skip_next_lf = false;
    let mut crlf_count: usize = 0;
    let mut lf_count: usize = 0;
    let mut cr_count: usize = 0;

    for idx in memchr::memchr2_iter(b'\n', b'\r', scan_bytes) {
        if skip_next_lf && idx == pos && scan_bytes[idx] == b'\n' {
            skip_next_lf = false;
            pos = idx + 1;
            continue;
        }
        skip_next_lf = false;

        process_line(&scan_bytes[pos..idx]);

        if scan_bytes[idx] == b'\r' {
            if idx + 1 < scan_bytes.len() && scan_bytes[idx + 1] == b'\n' {
                crlf_count += 1;
                skip_next_lf = true;
            } else {
                cr_count += 1;
            }
        } else {
            lf_count += 1;
        }

        pos = idx + 1;
    }

    if pos < scan_bytes.len() {
        process_line(&scan_bytes[pos..]);
    } else if ends_with_newline && include_trailing_empty {
        process_line(b"");
    }

    let empty_lines = pure_empty_lines + whitespace_only_lines;
    let content_lines = total_lines.saturating_sub(empty_lines);
    let code_lines = content_lines.saturating_sub(comment_lines);
    let (empty_pct, content_pct, avg_line_len) = if total_lines > 0 {
        (
            round_one_decimal((empty_lines as f64 / total_lines as f64) * 100.0),
            round_one_decimal((content_lines as f64 / total_lines as f64) * 100.0),
            round_one_decimal(char_count as f64 / total_lines as f64),
        )
    } else {
        (0.0, 0.0, 0.0)
    };

    let detected_newline = classify_newline_format(crlf_count, lf_count, cr_count);
    let total_preview_count = preview_lines.len();

    FileStats {
        filename,
        rel_path,
        abs_path: abs_path.clone(),
        path: abs_path,
        language,
        total_lines,
        empty_lines,
        content_lines,
        code_lines,
        comment_lines,
        pure_empty_lines,
        whitespace_only_lines,
        empty_pct,
        content_pct,
        max_line_len,
        max_line_num,
        avg_line_len,
        char_count,
        word_count,
        file_size_bytes,
        file_size_formatted: format_file_size(file_size_bytes),
        ends_with_newline,
        detected_newline,
        is_binary: false,
        preview_lines,
        preview_truncated,
        total_preview_count,
        error: None,
    }
}

pub fn count_file_lines(
    path: &Path,
    rel_path_override: Option<&str>,
    include_trailing_empty: bool,
    treat_whitespace_as_empty: bool,
    with_preview: bool,
) -> Result<FileStats, String> {
    let metadata = fs::metadata(path).map_err(|e| e.to_string())?;
    let file_size_bytes = metadata.len();
    let abs_path = path.canonicalize().unwrap_or_else(|_| path.to_path_buf());
    let filename = path
        .file_name()
        .map(|f| f.to_string_lossy().to_string())
        .unwrap_or_else(|| "unknown".to_string());
    let rel_path = rel_path_override
        .map(|s| s.to_string())
        .unwrap_or_else(|| filename.clone());
    let abs_path_str = abs_path.to_string_lossy().to_string();

    if file_size_bytes == 0 {
        return Ok(empty_stats(
            filename,
            rel_path,
            abs_path_str,
            0,
            false,
            "None",
        ));
    }

    if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
        if is_binary_extension(&ext.to_lowercase()) {
            return Ok(empty_stats(
                filename,
                rel_path,
                abs_path_str,
                file_size_bytes,
                true,
                "None (Binary)",
            ));
        }
    }

    let buffer = fs::read(path).map_err(|e| e.to_string())?;
    if is_binary_buffer(&buffer) {
        return Ok(empty_stats(
            filename,
            rel_path,
            abs_path_str,
            file_size_bytes,
            true,
            "None (Binary)",
        ));
    }

    Ok(count_bytes_impl(
        &buffer,
        filename,
        rel_path,
        abs_path_str,
        file_size_bytes,
        include_trailing_empty,
        treat_whitespace_as_empty,
        with_preview,
    ))
}

pub fn count_text_lines(
    text: &str,
    filename: &str,
    include_trailing_empty: bool,
    treat_whitespace_as_empty: bool,
    with_preview: bool,
) -> FileStats {
    let bytes = text.as_bytes();
    count_bytes_impl(
        bytes,
        filename.to_string(),
        filename.to_string(),
        String::new(),
        bytes.len() as u64,
        include_trailing_empty,
        treat_whitespace_as_empty,
        with_preview,
    )
}

