'use strict';

async function apiCall(endpoint, body) {
    if (window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke) {
        const invoke = window.__TAURI__.core.invoke;
        switch (endpoint) {
            case 'open-external-url':
                return await invoke('open_external_url', { url: body.url });
            case 'dialog/choose-file': {
                const path = await invoke('choose_file_dialog');
                return { path: path || null };
            }
            case 'dialog/choose-folder': {
                const path = await invoke('choose_folder_dialog');
                return { path: path || null };
            }
            case 'dialog/choose-files': {
                const paths = await invoke('choose_files_dialog');
                return { paths: paths || [] };
            }
            case 'count-path':
                return await invoke('count_path', {
                    path: body.path,
                    includeTrailingEmpty: body.include_trailing_empty,
                    treatWhitespaceAsEmpty: body.treat_whitespace_as_empty,
                });
            case 'count-text-content':
                return await invoke('count_text', {
                    text: body.text,
                    filename: body.filename,
                    includeTrailingEmpty: body.include_trailing_empty,
                    treatWhitespaceAsEmpty: body.treat_whitespace_as_empty,
                });
            case 'scan-directory':
                return await invoke('scan_directory', {
                    path: body.path,
                    recursive: body.recursive,
                    includeTrailingEmpty: body.include_trailing_empty,
                    treatWhitespaceAsEmpty: body.treat_whitespace_as_empty,
                    customIgnores: body.custom_ignores || [],
                    ignoredDirs: Array.isArray(body.ignored_dirs) ? body.ignored_dirs : null,
                    skipBinaries: Boolean(body.skip_binaries),
                });
            case 'batch-scan-paths':
                return await invoke('batch_scan_paths', {
                    paths: body.paths,
                    includeTrailingEmpty: body.include_trailing_empty,
                    treatWhitespaceAsEmpty: body.treat_whitespace_as_empty,
                });
            case 'inspect-path':
                return await invoke('inspect_path', { path: body.path });
            case 'get-startup-paths':
                return await invoke('get_startup_paths');
            case 'save-file-content':
                return await invoke('save_file_content', { path: body.path, content: body.content });
            case 'save-text-file-dialog':
                return await invoke('save_text_file_dialog', {
                    defaultName: body.defaultName,
                    filterName: body.filterName,
                    extensions: body.extensions,
                    content: body.content,
                });
            case 'get-file-mtime':
                return await invoke('get_file_mtime', { path: body.path });
            case 'inspect-binary':
                return await invoke('inspect_binary', { path: body.path });
            default:
                throw new Error('Unknown command: ' + endpoint);
        }
    } else {
        const res = await fetch('/api/' + endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: body ? JSON.stringify(body) : undefined,
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({ error: 'Request failed' }));
            throw new Error(err.error || 'Request failed');
        }
        return await res.json();
    }
}

function openExternalUrl(url) {
    if (!url) return;
    apiCall('open-external-url', { url }).catch(() => {
        window.open(url, '_blank');
    });
}


function openFileNative() {
    openBatchFilesNative();
}

function openFolderNative() {
    apiCall('dialog/choose-folder')
        .then((data) => {
            if (data && data.path) {
                document.getElementById('dirpath-input').value = data.path;
                scanPathFolder(data.path);
                switchTab('batch');
            } else if (data && data.unsupported) {
                document.getElementById('batch-dir-input').click();
            }
        })
        .catch(() => {
            document.getElementById('batch-dir-input').click();
        });
}

function openBatchFilesNative() {
    apiCall('dialog/choose-files')
        .then(async (data) => {
            if (data && data.paths && data.paths.length) {
                if (data.paths.length === 1) {
                    if (!(await confirmDiscardDirty())) return;
                    const single = data.paths[0];
                    document.getElementById('filepath-input').value = single;
                    countFromPath(single);
                    displayDropResultCard(single, 'file');
                    switchTab('file');
                } else {
                    processBatchPathsDirectly(data.paths);
                    displayDropResultCard(`${data.paths.length} files selected`, 'batch_paths');
                    switchTab('batch');
                }
            } else if (data && data.unsupported) {
                document.getElementById('batch-files-input').click();
            }
        })
        .catch(() => {
            document.getElementById('batch-files-input').click();
        });
}


function clearDragOverlay() {
    windowDragDepth = 0;
    const overlay = document.getElementById('window-drag-overlay');
    if (overlay) overlay.classList.remove('active');
}

async function handleTauriDroppedPaths(paths) {
    if (!paths || !paths.length) return;
    const dropKey = paths.join('|');
    const now = Date.now();
    if (dropKey === lastDropKey && now - lastDropTime < 300) return;
    lastDropKey = dropKey;
    lastDropTime = now;
    if (paths.length === 1) {
        const single = paths[0];
        try {
            const kind = await apiCall('inspect-path', { path: single });
            if (kind === 'directory') {
                document.getElementById('dirpath-input').value = single;
                scanPathFolder(single);
                displayDropResultCard(single, 'directory');
                switchTab('batch');
                return;
            }
        } catch (_) {}
        if (!(await confirmDiscardDirty())) return;
        document.getElementById('filepath-input').value = single;
        countFromPath(single);
        displayDropResultCard(single, 'file');
        switchTab('file');
    } else {
        switchTab('batch');
        processBatchPathsDirectly(paths);
    }
}

function handleAnyDropEvent(e) {
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        const fileList = Array.from(e.dataTransfer.files);
        const filePaths = fileList.map((f) => f.path).filter((p) => Boolean(p));
        if (filePaths.length === fileList.length && filePaths.length > 0) {
            handleTauriDroppedPaths(filePaths);
            return;
        }
    }

    const uriList = e.dataTransfer ? e.dataTransfer.getData('text/uri-list') : null;
    if (uriList) {
        handleDroppedUriList(uriList, e);
        return;
    }

    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        if (e.dataTransfer.files.length === 1) {
            handleFilePicked(e.dataTransfer.files[0]);
            displayDropResultCard(e.dataTransfer.files[0].name, 'file');
        } else {
            switchTab('batch');
            handleBatchFilesPicked(e.dataTransfer.files);
        }
    }
}

function handleDroppedUriList(uriList, dropEvent) {
    const lines = uriList
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => Boolean(l));
    const parsedPaths = [];
    for (const u of lines) {
        if (u.startsWith('file://')) {
            try {
                const path = decodeURIComponent(new URL(u).pathname);
                if (path) parsedPaths.push(path);
            } catch (_) {
                parsedPaths.push(u.replace('file://', ''));
            }
        } else if (u.startsWith('/') || /^[a-zA-Z]:\\/.test(u)) {
            parsedPaths.push(u);
        }
    }

    if (parsedPaths.length > 0) {
        handleTauriDroppedPaths(parsedPaths);
        return;
    }

    if (dropEvent && dropEvent.dataTransfer && dropEvent.dataTransfer.files && dropEvent.dataTransfer.files.length) {
        handleFilePicked(dropEvent.dataTransfer.files[0]);
    }
}

function displayDropResultCard(name, type) {
    const filename = getPathBasename(name) || name;
    showToast(type === 'file' ? `Opened ${filename}` : `Scanning ${filename}...`);
}


function formatBytesClientSide(bytes) {
    if (!bytes || bytes <= 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
    return (i === 0 ? bytes : parseFloat((bytes / Math.pow(k, i)).toFixed(1))) + ' ' + (sizes[i] || 'B');
}

function classifyNewlineClientSide(crlf, lf, cr) {
    const kinds = (crlf > 0 ? 1 : 0) + (lf > 0 ? 1 : 0) + (cr > 0 ? 1 : 0);
    if (kinds === 0) return 'None';
    let dominant = 'CR';
    if (crlf >= lf && crlf >= cr) dominant = 'CRLF';
    else if (lf >= crlf && lf >= cr) dominant = 'LF';
    if (kinds > 1) return `Mixed (${dominant})`;
    if (dominant === 'CRLF') return 'CRLF (Windows)';
    if (dominant === 'LF') return 'LF (Unix/Mac)';
    return 'CR (Legacy Mac)';
}

function detectLanguageClientSide(filename) {
    const base = getPathBasename(filename).toLowerCase();
    if (base === 'makefile' || base === 'gnumakefile') return 'Makefile';
    if (base === 'dockerfile' || base.startsWith('dockerfile.')) return 'Dockerfile';
    if (base === 'cmakelists.txt') return 'CMake';
    if (base === 'cargo.toml' || base === 'pyproject.toml') return 'TOML';
    if (base.startsWith('.git') || base.startsWith('.env')) return 'Config';
    const dot = base.lastIndexOf('.');
    const ext = dot !== -1 ? base.slice(dot + 1) : '';
    const map = {
        rs: 'Rust', ts: 'TypeScript', mts: 'TypeScript', cts: 'TypeScript',
        tsx: 'TSX', js: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript', jsx: 'JSX',
        py: 'Python', pyw: 'Python', pyi: 'Python',
        c: 'C', h: 'C/C++ Header', cpp: 'C++', cc: 'C++', cxx: 'C++', hpp: 'C++',
        cs: 'C#', java: 'Java', go: 'Go', swift: 'Swift', kt: 'Kotlin', kts: 'Kotlin',
        php: 'PHP', rb: 'Ruby', sh: 'Shell', bash: 'Shell', zsh: 'Shell',
        ps1: 'PowerShell', html: 'HTML', htm: 'HTML', css: 'CSS', scss: 'SCSS', less: 'Less',
        json: 'JSON', jsonc: 'JSON', yaml: 'YAML', yml: 'YAML', toml: 'TOML',
        sql: 'SQL', lua: 'Lua', md: 'Markdown', markdown: 'Markdown', xml: 'XML',
        svg: 'SVG', vue: 'Vue', svelte: 'Svelte', dart: 'Dart', r: 'R', zig: 'Zig', nim: 'Nim',
        mmd: 'Mermaid', mermaid: 'Mermaid', drawio: 'Draw.io', excalidraw: 'Excalidraw',
        dot: 'Graphviz', gv: 'Graphviz', puml: 'PlantUML', plantuml: 'PlantUML',
        ini: 'Config', cfg: 'Config', conf: 'Config', txt: 'Plain Text', log: 'Plain Text',
    };
    if (map[ext]) return map[ext];
    const binMap = {
        png: 'PNG Image', jpg: 'JPEG Image', jpeg: 'JPEG Image', gif: 'GIF Image',
        webp: 'WebP Image', bmp: 'BMP Image', ico: 'ICO Icon', avif: 'AVIF Image',
        mp3: 'MP3 Audio', wav: 'WAV Audio', flac: 'FLAC Audio', ogg: 'OGG Audio',
        m4a: 'M4A Audio', aac: 'AAC Audio', mid: 'MIDI Audio', midi: 'MIDI Audio',
        mp4: 'MP4 Video', webm: 'WebM Video', mkv: 'MKV Video', mov: 'MOV Video',
        avi: 'AVI Video', ogv: 'OGV Video', pdf: 'PDF Document', zip: 'ZIP Archive',
        docx: 'Word Document', xlsx: 'Excel Workbook', exe: 'Windows Executable',
        dll: 'Dynamic Library', sqlite: 'SQLite Database', db: 'SQLite Database',
    };
    return binMap[ext] || 'Plain Text';
}

function getLineCommentPrefix(language) {
    if (['Rust', 'TypeScript', 'TSX', 'JavaScript', 'JSX', 'C', 'C/C++ Header', 'C++', 'C#', 'Java', 'Go', 'Swift', 'Kotlin', 'PHP', 'Dart', 'Zig', 'SCSS', 'Less'].includes(language)) {
        return '//';
    }
    if (['Python', 'Shell', 'PowerShell', 'Ruby', 'YAML', 'TOML', 'R', 'Dockerfile', 'Makefile', 'CMake', 'Config', 'Nim'].includes(language)) {
        return '#';
    }
    if (['SQL', 'Lua'].includes(language)) return '--';
    return null;
}

function countTextContentClientSide(filename, rawText, sizeBytes, withPreview = true) {
    const treatWs = document.getElementById('opt-ws') ? document.getElementById('opt-ws').checked : true;
    const editorMode = document.getElementById('opt-editor') ? document.getElementById('opt-editor').checked : false;
    const rawStr = typeof rawText === 'string' ? rawText : '';
    const actualBytes = sizeBytes ?? new Blob([rawStr]).size;
    const text = rawStr.startsWith('\uFEFF') ? rawStr.slice(1) : rawStr;
    const language = detectLanguageClientSide(filename);
    const linePrefix = getLineCommentPrefix(language);

    let isBinary = false;
    for (let i = 0; i < Math.min(text.length, 8192); i++) {
        if (text.charCodeAt(i) === 0) {
            isBinary = true;
            break;
        }
    }

    if (text.length === 0) {
        return {
            filename,
            rel_path: filename,
            language: isBinary ? 'Binary' : language,
            total_lines: 0,
            empty_lines: 0,
            pure_empty_lines: 0,
            whitespace_only_lines: 0,
            content_lines: 0,
            code_lines: 0,
            comment_lines: 0,
            empty_pct: 0,
            content_pct: 0,
            avg_line_len: 0,
            file_size_bytes: actualBytes,
            file_size_formatted: formatBytesClientSide(actualBytes),
            word_count: 0,
            char_count: 0,
            max_line_len: 0,
            max_line_num: 0,
            ends_with_newline: false,
            detected_newline: 'None',
            is_binary: isBinary,
            preview_lines: [],
            preview_truncated: false,
            total_preview_count: 0,
        };
    }

    let crlfCount = 0;
    let lfCount = 0;
    let crCount = 0;
    const nlRegex = /\r\n|\r|\n/g;
    let m;
    while ((m = nlRegex.exec(text)) !== null) {
        if (m[0] === '\r\n') crlfCount++;
        else if (m[0] === '\n') lfCount++;
        else crCount++;
    }

    const endsWithNewline = text.endsWith('\n') || text.endsWith('\r');
    const rawLines = text.split(/\r\n|\r|\n/);
    if (endsWithNewline && !editorMode && rawLines.length > 0 && rawLines[rawLines.length - 1] === '') {
        rawLines.pop();
    }

    let pureEmpty = 0;
    let wsEmpty = 0;
    let contentLines = 0;
    let commentLines = 0;
    const previewLines = withPreview ? [] : null;
    let maxLen = 0;
    let maxLineNum = 0;
    let totalWords = 0;
    let totalChars = 0;

    for (let i = 0; i < rawLines.length; i++) {
        const line = rawLines[i];
        const len = Array.from(line).length;
        totalChars += len;
        if (len > maxLen) {
            maxLen = len;
            maxLineNum = i + 1;
        }
        const trimmed = line.trim();
        if (trimmed) {
            totalWords += trimmed.split(/\s+/).length;
        }

        let ltype = 'content';
        if (line.length === 0) {
            pureEmpty++;
            ltype = 'empty';
        } else if (/^\s+$/.test(line)) {
            if (treatWs) {
                wsEmpty++;
                ltype = 'whitespace';
            } else {
                contentLines++;
                ltype = 'content';
            }
        } else {
            contentLines++;
            if (linePrefix && trimmed.startsWith(linePrefix)) {
                commentLines++;
                ltype = 'comment';
            } else {
                ltype = 'content';
            }
        }

        if (previewLines) {
            previewLines.push([i + 1, line, ltype]);
        }
    }

    const totalLines = rawLines.length;
    const totalEmpty = pureEmpty + wsEmpty;
    const codeLines = Math.max(0, contentLines - commentLines);
    const emptyPct = totalLines > 0 ? Math.round((totalEmpty / totalLines) * 1000) / 10 : 0;
    const contentPct = totalLines > 0 ? Math.round((contentLines / totalLines) * 1000) / 10 : 0;
    const avgLineLen = totalLines > 0 ? Math.round((totalChars / totalLines) * 10) / 10 : 0;

    return {
        filename,
        rel_path: filename,
        language: isBinary ? 'Binary' : language,
        total_lines: totalLines,
        empty_lines: totalEmpty,
        pure_empty_lines: pureEmpty,
        whitespace_only_lines: wsEmpty,
        content_lines: contentLines,
        code_lines: codeLines,
        comment_lines: commentLines,
        empty_pct: emptyPct,
        content_pct: contentPct,
        avg_line_len: avgLineLen,
        file_size_bytes: actualBytes,
        file_size_formatted: formatBytesClientSide(actualBytes),
        word_count: totalWords,
        char_count: totalChars,
        max_line_len: maxLen,
        max_line_num: maxLineNum,
        ends_with_newline: endsWithNewline,
        detected_newline: classifyNewlineClientSide(crlfCount, lfCount, crCount),
        is_binary: isBinary,
        preview_lines: previewLines || [],
        preview_truncated: false,
        total_preview_count: previewLines ? previewLines.length : 0,
    };
}

