use std::path::Path;

pub(crate) const BINARY_CHECK_BYTES: usize = 8192;

pub fn is_binary_extension(ext: &str) -> bool {
    matches!(
        ext,
        "png" | "jpg" | "jpeg" | "gif" | "bmp" | "ico" | "webp" | "avif" | "svgz" | "tiff" | "psd"
            | "mp4" | "avi" | "mkv" | "mov" | "wmv" | "flv" | "webm" | "m4v" | "ogv"
            | "mp3" | "wav" | "ogg" | "flac" | "aac" | "m4a" | "mid" | "midi"
            | "zip" | "tar" | "gz" | "bz2" | "xz" | "7z" | "rar" | "tgz"
            | "pdf" | "doc" | "docx" | "xls" | "xlsx" | "ppt" | "pptx"
            | "exe" | "dll" | "so" | "dylib" | "bin" | "iso" | "img" | "apk"
            | "woff" | "woff2" | "ttf" | "eot" | "otf"
            | "pyc" | "pyd" | "class" | "o" | "a" | "obj" | "lib"
            | "sqlite" | "db" | "wasm"
    )
}

pub fn detect_binary_label(ext: &str) -> &'static str {
    match ext {
        "png" | "jpg" | "jpeg" | "gif" | "bmp" | "ico" | "webp" | "avif" | "svgz" | "tiff"
        | "psd" => "Image",
        "mp3" | "wav" | "ogg" | "flac" | "aac" | "m4a" | "mid" | "midi" => "Audio",
        "mp4" | "avi" | "mkv" | "mov" | "wmv" | "flv" | "webm" | "m4v" | "ogv" => "Video",
        "pdf" => "PDF",
        "zip" | "tar" | "gz" | "bz2" | "xz" | "7z" | "rar" | "tgz" | "jar" => "Archive",
        "exe" | "dll" | "so" | "dylib" | "bin" | "apk" | "wasm" => "Executable",
        "sqlite" | "db" => "Database",
        _ => "Binary",
    }
}

pub fn is_binary_buffer(bytes: &[u8]) -> bool {
    let check_len = bytes.len().min(BINARY_CHECK_BYTES);
    memchr::memchr(0, &bytes[..check_len]).is_some()
}

pub fn detect_language(filename: &str) -> &'static str {
    let base = Path::new(filename)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(filename);
    let lower = base.to_lowercase();

    match lower.as_str() {
        "makefile" | "gnumakefile" => return "Makefile",
        "dockerfile" => return "Dockerfile",
        "cmakelists.txt" => return "CMake",
        "cargo.toml" | "pyproject.toml" => return "TOML",
        "cargo.lock" | "package-lock.json" => return if lower.ends_with(".json") { "JSON" } else { "TOML" },
        ".gitignore" | ".gitattributes" | ".editorconfig" | ".env" => return "Config",
        _ => {}
    }

    if lower.starts_with("dockerfile.") {
        return "Dockerfile";
    }
    if lower.starts_with(".env.") {
        return "Config";
    }

    let ext = Path::new(&lower)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("");

    match ext {
        "rs" => "Rust",
        "ts" | "mts" | "cts" => "TypeScript",
        "tsx" => "TSX",
        "js" | "mjs" | "cjs" => "JavaScript",
        "jsx" => "JSX",
        "py" | "pyw" | "pyi" => "Python",
        "c" => "C",
        "h" => "C/C++ Header",
        "cpp" | "cc" | "cxx" | "hpp" | "hh" | "hxx" => "C++",
        "cs" => "C#",
        "java" => "Java",
        "go" => "Go",
        "swift" => "Swift",
        "kt" | "kts" => "Kotlin",
        "php" => "PHP",
        "rb" | "rake" => "Ruby",
        "sh" | "bash" | "zsh" | "fish" => "Shell",
        "ps1" | "psm1" | "psd1" => "PowerShell",
        "html" | "htm" => "HTML",
        "css" => "CSS",
        "scss" | "sass" => "SCSS",
        "less" => "Less",
        "json" | "jsonc" => "JSON",
        "yaml" | "yml" => "YAML",
        "toml" => "TOML",
        "sql" => "SQL",
        "lua" => "Lua",
        "md" | "markdown" | "mdx" => "Markdown",
        "xml" | "plist" | "csproj" | "metainfo" => "XML",
        "svg" => "SVG",
        "mmd" | "mermaid" => "Mermaid",
        "drawio" => "Draw.io",
        "excalidraw" => "Excalidraw",
        "dot" | "gv" => "Graphviz",
        "puml" | "plantuml" => "PlantUML",
        "vue" => "Vue",
        "svelte" => "Svelte",
        "dart" => "Dart",
        "r" => "R",
        "zig" => "Zig",
        "nim" => "Nim",
        "ini" | "cfg" | "conf" | "desktop" => "Config",
        "txt" | "log" | "csv" | "tsv" => "Plain Text",
        _ => "Plain Text",
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum CommentStyle {
    None,
    CStyle,
    CssOnly,
    Hash,
    Python,
    Sql,
    Lua,
    Markup,
}

pub(crate) fn comment_style_for(language: &str) -> CommentStyle {
    match language {
        "Rust" | "TypeScript" | "TSX" | "JavaScript" | "JSX" | "C" | "C/C++ Header" | "C++"
        | "C#" | "Java" | "Go" | "Swift" | "Kotlin" | "PHP" | "Dart" | "Zig" | "SCSS"
        | "Less" => CommentStyle::CStyle,
        "CSS" => CommentStyle::CssOnly,
        "Python" => CommentStyle::Python,
        "Shell" | "PowerShell" | "Ruby" | "YAML" | "TOML" | "R" | "Dockerfile" | "Makefile"
        | "CMake" | "Config" | "Nim" => CommentStyle::Hash,
        "SQL" => CommentStyle::Sql,
        "Lua" => CommentStyle::Lua,
        "HTML" | "XML" | "SVG" | "Vue" | "Svelte" => CommentStyle::Markup,
        _ => CommentStyle::None,
    }
}

pub(crate) struct CommentTracker {
    style: CommentStyle,
    in_block: bool,
    py_delim: &'static str,
}

impl CommentTracker {
    pub(crate) fn new(language: &str) -> Self {
        Self {
            style: comment_style_for(language),
            in_block: false,
            py_delim: "",
        }
    }

    fn check_delimited_block(
        &mut self,
        trimmed: &str,
        open: &str,
        close: &str,
        line_prefix: Option<&str>,
    ) -> bool {
        if self.in_block {
            if let Some(end_idx) = trimmed.find(close) {
                self.in_block = false;
                let rest = trimmed[end_idx + close.len()..].trim();
                if rest.is_empty() {
                    return true;
                }
                if let Some(lp) = line_prefix {
                    if rest.starts_with(lp) {
                        return true;
                    }
                }
                return self.check_delimited_block(rest, open, close, line_prefix);
            }
            return true;
        }

        if let Some(lp) = line_prefix {
            if trimmed.starts_with(lp) {
                return true;
            }
        }

        if trimmed.starts_with(open) {
            let after_open = &trimmed[open.len()..];
            if let Some(end_idx) = after_open.find(close) {
                let rest = after_open[end_idx + close.len()..].trim();
                if rest.is_empty() {
                    return true;
                }
                return self.check_delimited_block(rest, open, close, line_prefix);
            } else {
                self.in_block = true;
                return true;
            }
        }

        false
    }

    pub(crate) fn classify_non_empty(&mut self, line: &str) -> bool {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            return false;
        }

        match self.style {
            CommentStyle::None => false,
            CommentStyle::CStyle => self.check_delimited_block(trimmed, "/*", "*/", Some("//")),
            CommentStyle::CssOnly => self.check_delimited_block(trimmed, "/*", "*/", None),
            CommentStyle::Hash => trimmed.starts_with('#'),
            CommentStyle::Python => {
                if self.in_block {
                    if let Some(end_idx) = trimmed.find(self.py_delim) {
                        let rest = trimmed[end_idx + self.py_delim.len()..].trim();
                        self.in_block = false;
                        self.py_delim = "";
                        return rest.is_empty() || rest.starts_with('#');
                    }
                    return true;
                }
                if trimmed.starts_with('#') {
                    return true;
                }
                for delim in ["\"\"\"", "'''"] {
                    if let Some(after_open) = trimmed.strip_prefix(delim) {
                        if let Some(end_idx) = after_open.find(delim) {
                            let rest = after_open[end_idx + delim.len()..].trim();
                            return rest.is_empty() || rest.starts_with('#');
                        } else {
                            self.in_block = true;
                            self.py_delim = delim;
                            return true;
                        }
                    }
                }
                false
            }
            CommentStyle::Sql => self.check_delimited_block(trimmed, "/*", "*/", Some("--")),
            CommentStyle::Lua => {
                if self.in_block {
                    if let Some(end_idx) = trimmed.find("]]") {
                        self.in_block = false;
                        let rest = trimmed[end_idx + 2..].trim();
                        return rest.is_empty() || rest.starts_with("--");
                    }
                    return true;
                }
                if trimmed.starts_with("--[[") {
                    let after = &trimmed[4..];
                    if let Some(end_idx) = after.find("]]") {
                        let rest = after[end_idx + 2..].trim();
                        return rest.is_empty() || rest.starts_with("--");
                    } else {
                        self.in_block = true;
                        return true;
                    }
                }
                trimmed.starts_with("--")
            }
            CommentStyle::Markup => self.check_delimited_block(trimmed, "<!--", "-->", None),
        }
    }
}

