use linecounter::counter::{count_file_lines, count_text_lines, scan_directory_tree, FileStats};
use std::env;
use std::io::Read;
use std::path::Path;
use std::process;

fn truncate_left(s: &str, max_chars: usize) -> String {
    let char_count = s.chars().count();
    if char_count <= max_chars {
        s.to_string()
    } else if max_chars <= 3 {
        s.chars().skip(char_count - max_chars).collect()
    } else {
        let tail: String = s.chars().skip(char_count - (max_chars - 3)).collect();
        format!("...{}", tail)
    }
}

fn print_usage(prog: &str) {
    println!("LineCounter {} (Rust SIMD Engine)", env!("CARGO_PKG_VERSION"));
    println!("Usage: {} <file-or-dir|-> [OPTIONS]", prog);
    println!();
    println!("Options:");
    println!("  --no-recursive   Scan only the top level of a directory");
    println!("  --editor-mode    Count trailing empty line when file ends with newline");
    println!("  --strict-empty   Treat whitespace-only lines as content lines");
    println!("  --json           Output machine-readable JSON");
    println!("  -h, --help       Show this help message");
    println!("  -V, --version    Show version information");
    println!();
    println!("Examples:");
    println!("  {} main.rs", prog);
    println!("  {} . --json", prog);
    println!("  cat file.txt | {} -", prog);
}

fn print_single_stats(label: &str, res: &FileStats) {
    println!("{}", "=".repeat(64));
    println!(" File: {} [{}]", label, res.language);
    println!("{}", "=".repeat(64));
    println!(" TOTAL LINES (All):   {:>10}  (Empty lines included)", res.total_lines);
    println!(
        " Empty Lines:         {:>10}  (Pure: {}, Whitespace-only: {})",
        res.empty_lines, res.pure_empty_lines, res.whitespace_only_lines
    );
    println!(
        " Content Lines:       {:>10}  (Code: {}, Comments: {})",
        res.content_lines, res.code_lines, res.comment_lines
    );
    println!(
        " File Size:           {:>10} ({} bytes)",
        res.file_size_formatted, res.file_size_bytes
    );
    println!(" Total Words:         {:>10}", res.word_count);
    println!(" Total Characters:    {:>10}", res.char_count);
    println!(" Avg / Max Line:      {:>10} / {} chars (Line #{})", res.avg_line_len, res.max_line_len, res.max_line_num);
    println!(" Detected Line End:   {}", res.detected_newline);
    println!("{}", "=".repeat(64));
}

fn print_file_stats(path_str: &str, editor_mode: bool, strict_empty: bool, json_mode: bool) {
    let p = Path::new(path_str);
    if !p.exists() {
        eprintln!("Error: Target '{}' not found.", path_str);
        process::exit(1);
    }

    match count_file_lines(p, None, editor_mode, !strict_empty, false) {
        Ok(res) => {
            if json_mode {
                match serde_json::to_string_pretty(&res) {
                    Ok(j) => println!("{}", j),
                    Err(e) => {
                        eprintln!("Error serializing JSON: {}", e);
                        process::exit(1);
                    }
                }
            } else {
                print_single_stats(path_str, &res);
            }
        }
        Err(e) => {
            eprintln!("Error counting file: {}", e);
            process::exit(1);
        }
    }
}

fn print_stdin_stats(editor_mode: bool, strict_empty: bool, json_mode: bool) {
    let mut buf = String::new();
    if let Err(e) = std::io::stdin().read_to_string(&mut buf) {
        eprintln!("Error reading stdin: {}", e);
        process::exit(1);
    }
    let res = count_text_lines(&buf, "<stdin>", editor_mode, !strict_empty, false);
    if json_mode {
        match serde_json::to_string_pretty(&res) {
            Ok(j) => println!("{}", j),
            Err(e) => {
                eprintln!("Error serializing JSON: {}", e);
                process::exit(1);
            }
        }
    } else {
        print_single_stats("<stdin>", &res);
    }
}

fn print_dir_stats(
    path_str: &str,
    recursive: bool,
    editor_mode: bool,
    strict_empty: bool,
    json_mode: bool,
) {
    let p = Path::new(path_str);
    if !p.exists() {
        eprintln!("Error: Target directory '{}' not found.", path_str);
        process::exit(1);
    }

    match scan_directory_tree(p, recursive, editor_mode, !strict_empty) {
        Ok(summary) => {
            if json_mode {
                match serde_json::to_string_pretty(&summary) {
                    Ok(j) => println!("{}", j),
                    Err(e) => {
                        eprintln!("Error serializing JSON: {}", e);
                        process::exit(1);
                    }
                }
                return;
            }

            println!("{}", "=".repeat(72));
            println!(
                " Scanning Directory: {} (Recursive: {})",
                path_str, recursive
            );
            println!("{}", "=".repeat(72));
            println!(
                " {:<35} {:>8} {:>8} {:>8} {:>9}",
                "File / Relative Path", "Total", "Empty", "Content", "Size"
            );
            println!("{}", "-".repeat(72));

            for f in &summary.files {
                let short_name = truncate_left(&f.rel_path, 35);
                println!(
                    " {:<35} {:>8} {:>8} {:>8} {:>9}",
                    short_name, f.total_lines, f.empty_lines, f.content_lines, f.file_size_formatted
                );
            }

            println!("{}", "=".repeat(72));
            println!(
                " Files: {} | Total: {} | Empty: {} ({:.1}%) | Content: {} ({:.1}%) | Size: {}",
                summary.total_files,
                summary.total_lines,
                summary.total_empty_lines,
                summary.overall_empty_pct,
                summary.total_content_lines,
                summary.overall_content_pct,
                summary.total_size_formatted
            );
            println!(
                " Code Lines: {} | Comment Lines: {} | Words: {} | Characters: {}",
                summary.total_code_lines, summary.total_comment_lines, summary.total_words, summary.total_chars
            );
            if !summary.language_breakdown.is_empty() {
                let top_langs: Vec<String> = summary
                    .language_breakdown
                    .iter()
                    .take(5)
                    .map(|l| format!("{} ({:.1}%)", l.language, l.pct))
                    .collect();
                println!(" Languages: {}", top_langs.join(" • "));
            }
            println!("{}", "=".repeat(72));
        }
        Err(e) => {
            eprintln!("Error scanning directory: {}", e);
            process::exit(1);
        }
    }
}

fn main() {
    let args: Vec<String> = env::args().collect();
    let prog = args.first().map(|s| s.as_str()).unwrap_or("linecounter");

    let mut target: Option<String> = None;
    let mut recursive = true;
    let mut editor_mode = false;
    let mut strict_empty = false;
    let mut json_mode = false;

    for arg in args.iter().skip(1) {
        match arg.as_str() {
            "-h" | "--help" => {
                print_usage(prog);
                return;
            }
            "-V" | "--version" => {
                println!("linecounter {}", env!("CARGO_PKG_VERSION"));
                return;
            }
            "--no-recursive" => recursive = false,
            "--editor-mode" => editor_mode = true,
            "--strict-empty" => strict_empty = true,
            "--json" => json_mode = true,
            "-" => {
                if target.is_some() {
                    eprintln!("Error: Multiple targets specified.");
                    process::exit(1);
                }
                target = Some("-".to_string());
            }
            flag if flag.starts_with("--") || (flag.starts_with('-') && flag.len() > 1) => {
                eprintln!("Error: Unknown option '{}'. Run with --help for usage.", flag);
                process::exit(1);
            }
            path => {
                if target.is_some() {
                    eprintln!("Error: Multiple targets specified ('{}').", path);
                    process::exit(1);
                }
                target = Some(path.to_string());
            }
        }
    }

    let Some(target) = target else {
        print_usage(prog);
        return;
    };

    if target == "-" {
        print_stdin_stats(editor_mode, strict_empty, json_mode);
        return;
    }

    let p = Path::new(&target);
    if p.is_dir() {
        print_dir_stats(&target, recursive, editor_mode, strict_empty, json_mode);
    } else {
        print_file_stats(&target, editor_mode, strict_empty, json_mode);
    }
}
