pub mod binary;
pub mod engine;
pub mod languages;
pub mod scanner;
pub mod types;

pub use binary::{
    compute_sha256_hex, compute_shannon_entropy, encode_base64, inspect_binary_file,
};
pub use engine::{count_file_lines, count_text_lines};
pub use languages::{detect_binary_label, detect_language, is_binary_buffer, is_binary_extension};
pub use scanner::{
    scan_directory_tree, scan_directory_tree_with_ignored_dirs, scan_directory_tree_with_options,
    DEFAULT_IGNORED_DIRS,
};
pub use types::{
    format_file_size, BinaryInspection, DirectorySummary, FileStats, HexRow, LanguageStats,
    LinePreview, MAX_PREVIEW_LINES,
};

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn empty_text_has_zero_lines() {
        let stats = count_text_lines("", "empty.txt", false, true, true);
        assert_eq!(stats.total_lines, 0);
        assert_eq!(stats.empty_lines, 0);
        assert_eq!(stats.content_lines, 0);
        assert_eq!(stats.detected_newline, "None");
        assert!(stats.preview_lines.is_empty());

        let bom_only = count_text_lines("\u{FEFF}", "bom.txt", false, true, true);
        assert_eq!(bom_only.total_lines, 0);
        assert_eq!(bom_only.file_size_bytes, 3);
    }

    #[test]
    fn trailing_newline_and_whitespace_rules() {
        let text = "\u{FEFF}hello world\n\n   \t \nlast\n";
        let default_stats = count_text_lines(text, "sample.txt", false, true, true);
        assert_eq!(default_stats.total_lines, 4);
        assert_eq!(default_stats.pure_empty_lines, 1);
        assert_eq!(default_stats.whitespace_only_lines, 1);
        assert_eq!(default_stats.empty_lines, 2);
        assert_eq!(default_stats.content_lines, 2);
        assert_eq!(default_stats.word_count, 3);
        assert_eq!(default_stats.char_count, "hello world".len() + 5 + "last".len());
        assert_eq!(default_stats.detected_newline, "LF (Unix/Mac)");
        assert!(default_stats.ends_with_newline);

        let editor_stats = count_text_lines(text, "sample.txt", true, false, true);
        assert_eq!(editor_stats.total_lines, 5);
        assert_eq!(editor_stats.pure_empty_lines, 2);
        assert_eq!(editor_stats.whitespace_only_lines, 0);
        assert_eq!(editor_stats.content_lines, 3);
    }

    #[test]
    fn crlf_cr_and_mixed_line_endings() {
        let crlf = count_text_lines("a\r\nb\r\n", "win.txt", false, true, true);
        assert_eq!(crlf.total_lines, 2);
        assert_eq!(crlf.detected_newline, "CRLF (Windows)");

        let cr = count_text_lines("a\rb\rc", "mac.txt", false, true, true);
        assert_eq!(cr.total_lines, 3);
        assert_eq!(cr.detected_newline, "CR (Legacy Mac)");

        let mixed = count_text_lines("a\r\nb\nc\nd", "mix.txt", false, true, false);
        assert_eq!(mixed.total_lines, 4);
        assert_eq!(mixed.detected_newline, "Mixed (LF)");
        assert!(mixed.preview_lines.is_empty());
    }

    #[test]
    fn unicode_char_and_word_counts() {
        let stats = count_text_lines("héllo 世界\n🦀 rust", "uni.txt", false, true, true);
        assert_eq!(stats.total_lines, 2);
        assert_eq!(stats.word_count, 4);
        assert_eq!(stats.char_count, 8 + 6);
        assert_eq!(stats.max_line_len, 8);
        assert_eq!(stats.max_line_num, 1);
    }

    #[test]
    fn binary_and_size_helpers() {
        assert_eq!(format_file_size(0), "0 B");
        assert_eq!(format_file_size(512), "512 B");
        assert_eq!(format_file_size(1536), "1.5 KB");
        assert!(is_binary_extension("png"));
        assert!(!is_binary_extension("rs"));
        assert!(is_binary_buffer(b"abc\0def"));
        assert!(!is_binary_buffer(b"plain utf-8 text\n"));
    }

    #[test]
    fn scan_directory_named_build_and_nested_rel_paths() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("linecounter_test_{}", stamp));
        let build_root = root.join("build");
        let nested = build_root.join("sub");
        let ignored = build_root.join("node_modules");
        fs::create_dir_all(&nested).unwrap();
        fs::create_dir_all(&ignored).unwrap();
        fs::write(build_root.join("a.rs"), "fn main() {}\n").unwrap();
        fs::write(nested.join("b.rs"), "let x = 1;\n\n").unwrap();
        fs::write(ignored.join("skip.js"), "console.log(1);\n").unwrap();

        let summary = scan_directory_tree(&build_root, true, false, true).unwrap();
        assert_eq!(summary.total_files, 2);
        assert_eq!(summary.files[0].rel_path, "a.rs");
        assert_eq!(summary.files[1].rel_path, "sub/b.rs");
        assert_eq!(summary.total_lines, 3);
        assert_eq!(summary.total_empty_lines, 1);
        assert_eq!(summary.total_content_lines, 2);

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn language_detection_and_comment_counting() {
        assert_eq!(detect_language("src/main.rs"), "Rust");
        assert_eq!(detect_language("Makefile"), "Makefile");
        assert_eq!(detect_language("Dockerfile.prod"), "Dockerfile");
        assert_eq!(detect_language("app.tsx"), "TSX");
        assert_eq!(detect_language("notes.unknown"), "Plain Text");

        let rust_src = "// header\n/* block\n   comment */\nlet x = 1; // inline\n\nfn main() {}\n";
        let rs = count_text_lines(rust_src, "main.rs", false, true, true);
        assert_eq!(rs.language, "Rust");
        assert_eq!(rs.total_lines, 6);
        assert_eq!(rs.empty_lines, 1);
        assert_eq!(rs.comment_lines, 3);
        assert_eq!(rs.code_lines, 2);
        assert_eq!(rs.code_lines + rs.comment_lines, rs.content_lines);
        assert_eq!(rs.preview_lines[0].2, "comment");
        assert_eq!(rs.preview_lines[3].2, "content");

        let py_src = "# top\n\"\"\"\ndoc\n\"\"\"\nx = 42\n";
        let py = count_text_lines(py_src, "app.py", false, true, true);
        assert_eq!(py.language, "Python");
        assert_eq!(py.comment_lines, 4);
        assert_eq!(py.code_lines, 1);

        let html_src = "<!-- note -->\n<div>hi</div>\n";
        let html = count_text_lines(html_src, "index.html", false, true, false);
        assert_eq!(html.language, "HTML");
        assert_eq!(html.comment_lines, 1);
        assert_eq!(html.code_lines, 1);
    }

    #[test]
    fn scan_with_custom_ignores_skip_binaries_and_language_breakdown() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("linecounter_opts_test_{}", stamp));
        let vendor = root.join("vendor");
        fs::create_dir_all(&vendor).unwrap();
        fs::write(root.join("lib.rs"), "// c\nfn f() {}\n").unwrap();
        fs::write(root.join("app.py"), "# p\nprint(1)\nprint(2)\n").unwrap();
        fs::write(root.join("skip.tmp"), "temp\n").unwrap();
        fs::write(root.join("image.png"), b"\x89PNG\r\n\x1a\n\0\0\0").unwrap();
        fs::write(vendor.join("dep.js"), "console.log(1);\n").unwrap();

        let ignores = vec!["*.tmp".to_string(), "vendor".to_string()];
        let summary =
            scan_directory_tree_with_options(&root, true, false, true, &ignores, true).unwrap();

        assert_eq!(summary.total_files, 2);
        assert_eq!(summary.total_lines, 5);
        assert_eq!(summary.total_code_lines, 3);
        assert_eq!(summary.total_comment_lines, 2);
        assert_eq!(summary.language_breakdown.len(), 2);
        assert_eq!(summary.language_breakdown[0].language, "Python");
        assert_eq!(summary.language_breakdown[0].total_lines, 3);
        assert_eq!(summary.language_breakdown[1].language, "Rust");
        assert_eq!(summary.language_breakdown[1].total_lines, 2);

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn sha256_and_base64_vectors() {
        assert_eq!(
            compute_sha256_hex(b""),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        assert_eq!(
            compute_sha256_hex(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert_eq!(encode_base64(b"Man"), "TWFu");
        assert_eq!(encode_base64(b"Ma"), "TWE=");
        assert_eq!(encode_base64(b"M"), "TQ==");
    }

    #[test]
    fn inspect_binary_png_wav_and_pdf() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("linecounter_bin_test_{}", stamp));
        fs::create_dir_all(&dir).unwrap();

        // Minimal PNG header (128x64, 8-bit RGBA)
        let mut png = Vec::new();
        png.extend_from_slice(b"\x89PNG\r\n\x1a\n");
        png.extend_from_slice(&13u32.to_be_bytes());
        png.extend_from_slice(b"IHDR");
        png.extend_from_slice(&128u32.to_be_bytes());
        png.extend_from_slice(&64u32.to_be_bytes());
        png.extend_from_slice(&[8, 6, 0, 0, 0]);
        png.extend_from_slice(&[0, 0, 0, 0]);
        let png_path = dir.join("sample.png");
        fs::write(&png_path, &png).unwrap();

        let png_info = inspect_binary_file(&png_path).unwrap();
        assert_eq!(png_info.media_kind, "image");
        assert_eq!(png_info.mime_type, "image/png");
        assert!(png_info.preview_base64.is_some());
        assert!(png_info.metadata.iter().any(|(k, v)| k == "Dimensions" && v == "128 × 64 px"));
        assert!(!png_info.hex_rows.is_empty());

        // Minimal WAV header (44100 Hz, Stereo, 16-bit, 176400 bytes = 1s)
        let mut wav = Vec::new();
        wav.extend_from_slice(b"RIFF");
        wav.extend_from_slice(&36u32.to_le_bytes());
        wav.extend_from_slice(b"WAVE");
        wav.extend_from_slice(b"fmt ");
        wav.extend_from_slice(&16u32.to_le_bytes());
        wav.extend_from_slice(&1u16.to_le_bytes()); // PCM
        wav.extend_from_slice(&2u16.to_le_bytes()); // stereo
        wav.extend_from_slice(&44100u32.to_le_bytes());
        wav.extend_from_slice(&176400u32.to_le_bytes());
        wav.extend_from_slice(&4u16.to_le_bytes());
        wav.extend_from_slice(&16u16.to_le_bytes());
        wav.extend_from_slice(b"data");
        wav.extend_from_slice(&176400u32.to_le_bytes());
        let wav_path = dir.join("tone.wav");
        fs::write(&wav_path, &wav).unwrap();

        let wav_info = inspect_binary_file(&wav_path).unwrap();
        assert_eq!(wav_info.media_kind, "audio");
        assert!(wav_info.metadata.iter().any(|(k, v)| k == "Sample Rate" && v == "44100 Hz"));
        assert!(wav_info.metadata.iter().any(|(k, v)| k == "Duration" && v == "0:01"));

        // Minimal PDF
        let pdf_path = dir.join("doc.pdf");
        fs::write(&pdf_path, b"%PDF-1.7\n1 0 obj << /Type /Pages /Count 2 >>\n2 0 obj << /Type /Page >>\n3 0 obj << /Type /Page >>\n").unwrap();
        let pdf_info = inspect_binary_file(&pdf_path).unwrap();
        assert_eq!(pdf_info.media_kind, "pdf");
        assert!(pdf_info.metadata.iter().any(|(k, v)| k == "PDF Version" && v == "1.7"));
        assert!(pdf_info.metadata.iter().any(|(k, v)| k == "Pages (est.)" && v == "2"));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn scan_with_editable_ignored_dirs() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("linecounter_ignored_test_{}", stamp));
        let build_dir = root.join("build");
        let node_modules = root.join("node_modules");
        let custom_skip = root.join("custom_skip");
        fs::create_dir_all(&build_dir).unwrap();
        fs::create_dir_all(&node_modules).unwrap();
        fs::create_dir_all(&custom_skip).unwrap();
        fs::write(build_dir.join("out.js"), "console.log(1);\n").unwrap();
        fs::write(node_modules.join("dep.js"), "module.exports = {};\n").unwrap();
        fs::write(custom_skip.join("skip.rs"), "fn skip() {}\n").unwrap();

        let empty_list: [String; 0] = [];
        let all_summary = scan_directory_tree_with_ignored_dirs(
            &root,
            true,
            false,
            true,
            &[],
            Some(&empty_list),
            false,
        )
        .unwrap();
        assert_eq!(all_summary.total_files, 3);
        assert!(all_summary.files.iter().any(|f| f.rel_path == "build/out.js"));
        assert!(all_summary.files.iter().any(|f| f.rel_path == "node_modules/dep.js"));
        assert!(all_summary.files.iter().any(|f| f.rel_path == "custom_skip/skip.rs"));

        let custom_list = vec!["custom_skip".to_string()];
        let filtered_summary = scan_directory_tree_with_ignored_dirs(
            &root,
            true,
            false,
            true,
            &[],
            Some(&custom_list),
            false,
        )
        .unwrap();
        assert_eq!(filtered_summary.total_files, 2);
        assert!(filtered_summary.files.iter().any(|f| f.rel_path == "build/out.js"));
        assert!(filtered_summary.files.iter().any(|f| f.rel_path == "node_modules/dep.js"));
        assert!(!filtered_summary.files.iter().any(|f| f.rel_path == "custom_skip/skip.rs"));

        let _ = fs::remove_dir_all(&root);
    }
}
