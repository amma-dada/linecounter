'use strict';

async function handleFilePicked(file) {
    if (!file) return;
    stopFileWatch();
    currentFile = file;
    currentPath = null;
    document.getElementById('filepath-input').value = file.name;

    try {
        const ext = getFileExtClientSide(file.name);
        const probeBuf = await file.slice(0, 8192).arrayBuffer();
        const probeBytes = new Uint8Array(probeBuf);
        if (isBinaryExtensionClientSide(ext) || probeBytes.includes(0)) {
            renderStats({
                filename: file.name,
                total_lines: 0,
                empty_lines: 0,
                pure_empty_lines: 0,
                whitespace_only_lines: 0,
                non_empty_lines: 0,
                code_lines: 0,
                comment_lines: 0,
                blank_lines: 0,
                empty_percentage: 0,
                content_percentage: 0,
                file_size_bytes: file.size,
                file_size_formatted: formatBytesClientSide(file.size),
                word_count: 0,
                char_count: 0,
                char_count_no_spaces: 0,
                max_line_length: 0,
                avg_line_length: 0,
                line_ending: 'Binary',
                language: detectLanguageClientSide(file.name),
                is_binary: true,
                preview_lines: [],
                preview_truncated: false,
                total_preview_count: 0,
            });
            return;
        }
    } catch (_) {}

    const reader = new FileReader();
    reader.onload = function (e) {
        analyzeTextContent(file.name, e.target.result, file.size);
    };
    reader.readAsText(file);
}

// Native drop bridges
window.handleNativeDroppedFile = function (filePath) {
    document.getElementById('filepath-input').value = filePath;
    countFromPath(filePath);
    displayDropResultCard(filePath, 'file');
};

window.handleNativeDroppedDirectory = function (dirPath) {
    document.getElementById('dirpath-input').value = dirPath;
    scanPathFolder(dirPath);
    displayDropResultCard(dirPath, 'directory');
};

window.handleNativeDroppedBatch = function (paths) {
    switchTab('batch');
    processBatchPathsDirectly(paths);
};


function showFileEmptyDropzone() {
    const container = document.getElementById('preview-lines');
    if (!container) return;
    container.classList.remove('has-lines');
    setHidden(container, false);
    container.innerHTML = `
        <div id="file-empty-dropzone" class="embedded-dropzone">
            <div class="drop-icon-circle">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
            </div>
            <h2 class="drop-title">Drag & Drop Any File Here</h2>
            <p class="drop-subtitle">
                Drop any code or text file for instant line-by-line inspection, empty line breakdown, and live editing.
            </p>
            <div class="drop-actions">
                <button type="button" class="btn btn-primary" id="btn-empty-browse-files">Browse Files</button>
            </div>
        </div>
    `;
}

async function countFromPathInput() {
    const path = document.getElementById('filepath-input').value.trim();
    if (!path) return;
    if (!(await confirmDiscardDirty())) return;
    countFromPath(path);
}

function countFromPath(path, silentWatchReload = false) {
    if (currentPath !== path) {
        lastWatchedStamp = null;
    }
    currentPath = path;
    currentFile = null;

    apiCall('count-path', {
        path: path,
        include_trailing_empty: document.getElementById('opt-editor').checked,
        treat_whitespace_as_empty: document.getElementById('opt-ws').checked,
    })
        .then((data) => {
            if (data.error) {
                showToast('Error: ' + data.error);
            } else {
                addRecentEntry(STORAGE_KEYS.recentFiles, path);
                renderStats(data);
                refreshWatchStamp();
                if (silentWatchReload) {
                    showToast(`Auto-reloaded ${getPathBasename(path)}`);
                }
            }
        })
        .catch((e) => showToast('Failed: ' + e));
}

async function reloadCurrentFile() {
    if (!currentPath) {
        showToast('No disk file loaded to reload');
        return;
    }
    if (!(await confirmDiscardDirty('Discard unsaved edits and reload file from disk?'))) return;
    countFromPath(currentPath);
    showToast(`Reloaded ${getPathBasename(currentPath)}`);
}

async function refreshWatchStamp() {
    if (!currentPath) {
        lastWatchedStamp = null;
        return;
    }
    try {
        const res = await apiCall('get-file-mtime', { path: currentPath });
        if (Array.isArray(res) && res.length === 2) {
            lastWatchedStamp = `${res[0]}:${res[1]}`;
        }
    } catch (_) {}
}

function stopFileWatch() {
    if (fileWatchTimer) {
        clearInterval(fileWatchTimer);
        fileWatchTimer = null;
    }
    const btn = document.getElementById('btn-watch-file');
    if (btn) {
        btn.classList.remove('watch-active');
        btn.setAttribute('aria-pressed', 'false');
    }
}

function toggleFileWatch() {
    const btn = document.getElementById('btn-watch-file');
    if (fileWatchTimer) {
        stopFileWatch();
        showToast('File watch disabled');
        return;
    }
    if (!currentPath) {
        showToast('Open a file from disk first to watch for changes');
        return;
    }
    refreshWatchStamp();
    if (btn) {
        btn.classList.add('watch-active');
        btn.setAttribute('aria-pressed', 'true');
    }
    fileWatchTimer = setInterval(async () => {
        if (!currentPath || isFileDirty) return;
        try {
            const res = await apiCall('get-file-mtime', { path: currentPath });
            if (Array.isArray(res) && res.length === 2) {
                const stamp = `${res[0]}:${res[1]}`;
                if (lastWatchedStamp && stamp !== lastWatchedStamp) {
                    lastWatchedStamp = stamp;
                    countFromPath(currentPath, true);
                } else {
                    lastWatchedStamp = stamp;
                }
            }
        } catch (_) {}
    }, 2000);
    showToast(`Watching ${getPathBasename(currentPath)} for external changes`);
}

function recalculateCurrent() {
    saveUserPreferences();
    if (currentPath) {
        if (isEditorMode && isFileDirty) {
            const val = document.getElementById('editor-textarea').value;
            const stats = countTextContentClientSide(
                currentStats ? currentStats.filename : 'File',
                val,
                new Blob([val]).size,
                false
            );
            updateMetricCardsFromStats(stats);
        } else {
            countFromPath(currentPath);
        }
    } else if (currentFile) {
        handleFilePicked(currentFile);
    }
    updateLiveStats();
    if (currentBatchDir) {
        scanPathFolder(currentBatchDir, true);
    } else if (currentBatchPaths && currentBatchPaths.length) {
        processBatchPathsDirectly(currentBatchPaths);
    }
}


function analyzeTextContent(filename, text, sizeBytes) {
    apiCall('count-text-content', {
        filename,
        text,
        size_bytes: sizeBytes,
        include_trailing_empty: document.getElementById('opt-editor').checked,
        treat_whitespace_as_empty: document.getElementById('opt-ws').checked,
    })
        .then(renderStats)
        .catch(() => {
            const stats = countTextContentClientSide(filename, text, sizeBytes, true);
            renderStats(stats);
        });
}

function updateMetricCardsFromStats(stats) {
    document.getElementById('m-total').innerText = Number(stats.total_lines || 0).toLocaleString();
    document.getElementById('m-empty').innerText = Number(stats.empty_lines || 0).toLocaleString();
    document.getElementById('m-content').innerText = Number(stats.content_lines || 0).toLocaleString();
    document.getElementById('m-size').innerText = stats.file_size_formatted || '0 B';

    const contentSub = document.getElementById('m-content-sub');
    if (contentSub) {
        const codeCount = stats.code_lines ?? Math.max(0, (stats.content_lines || 0) - (stats.comment_lines || 0));
        const commentCount = stats.comment_lines ?? 0;
        contentSub.innerText = `Code: ${Number(codeCount).toLocaleString()} • Comments: ${Number(commentCount).toLocaleString()}`;
    }

    const langEl = document.getElementById('m-lang');
    if (langEl) {
        langEl.innerText = stats.language || (stats.is_binary ? 'Binary' : detectLanguageClientSide(stats.filename || ''));
    }

    const endingEl = document.getElementById('m-ending');
    if (stats.is_binary) {
        endingEl.innerText = 'BINARY';
        endingEl.classList.add('card-badge--binary');
        document.getElementById('status-quick-info').innerHTML = `<span class="bin-badge"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>BINARY FILE</span> ${escapeHtml(stats.filename || 'File')} • ${Number(stats.total_lines || 0).toLocaleString()} lines (${Number(stats.empty_lines || 0).toLocaleString()} empty)`;
    } else {
        endingEl.innerText = stats.detected_newline || 'None';
        endingEl.classList.remove('card-badge--binary');
        document.getElementById('status-quick-info').innerText = `${stats.filename || 'File'} • ${stats.language || 'Text'} • ${Number(stats.total_lines || 0).toLocaleString()} lines (${Number(stats.empty_lines || 0).toLocaleString()} empty)`;
    }

    document.getElementById('m-words').innerText = `${Number(stats.word_count || 0).toLocaleString()} words • ${Number(stats.char_count || 0).toLocaleString()} chars`;

    const maxLen = stats.max_line_len || 0;
    const maxLineNum = stats.max_line_num ? ` (#${stats.max_line_num})` : '';
    const maxLenElem = document.getElementById('m-max-len');
    if (maxLenElem) {
        maxLenElem.innerText = `${maxLen.toLocaleString()} chars${maxLineNum}`;
    }
    const avgLenElem = document.getElementById('m-avg-len');
    if (avgLenElem) {
        avgLenElem.innerText = `${stats.avg_line_len ?? 0} chars`;
    }

    const total = stats.total_lines || 0;
    const emptyPct = stats.empty_pct ?? (total > 0 ? Math.round((stats.empty_lines / total) * 1000) / 10 : 0);
    const contentPct = stats.content_pct ?? (total > 0 ? Math.round((stats.content_lines / total) * 1000) / 10 : 0);
    const codeLines = stats.code_lines ?? Math.max(0, (stats.content_lines || 0) - (stats.comment_lines || 0));
    const commentLines = stats.comment_lines ?? 0;
    const codePct = total > 0 ? Math.round((codeLines / total) * 1000) / 10 : 0;
    const commentPct = total > 0 ? Math.round((commentLines / total) * 1000) / 10 : 0;
    const purePct = total > 0 ? Math.round((stats.pure_empty_lines / total) * 1000) / 10 : 0;
    const wsPct = total > 0 ? Math.round(((stats.whitespace_only_lines || 0) / total) * 1000) / 10 : 0;

    document.getElementById('m-empty-pct').innerText = `${emptyPct}%`;
    document.getElementById('m-content-pct').innerText = `${contentPct}%`;
    document.getElementById('m-empty-sub').innerText = `Pure: ${stats.pure_empty_lines || 0} • Whitespace: ${stats.whitespace_only_lines || 0} (Click to jump)`;

    document.getElementById('filter-all-btn').innerText = `All Lines (${stats.total_lines || 0})`;
    document.getElementById('filter-empty-btn').innerText = `Empty (${stats.empty_lines || 0})`;
    document.getElementById('filter-content-btn').innerText = `Content (${stats.content_lines || 0})`;

    const compWrap = document.getElementById('composition-bar-wrap');
    if (compWrap) {
        if (total > 0 && !stats.is_binary) {
            compWrap.classList.add('is-visible');
            document.getElementById('comp-seg-code').style.width = `${codePct}%`;
            document.getElementById('comp-seg-comment').style.width = `${commentPct}%`;
            document.getElementById('comp-seg-pure').style.width = `${purePct}%`;
            document.getElementById('comp-seg-ws').style.width = `${wsPct}%`;
            document.getElementById('leg-code-pct').innerText = `${codePct}%`;
            document.getElementById('leg-comment-pct').innerText = `${commentPct}%`;
            document.getElementById('leg-pure-pct').innerText = `${purePct}%`;
            document.getElementById('leg-ws-pct').innerText = `${wsPct}%`;
        } else {
            compWrap.classList.remove('is-visible');
        }
    }
}

function buildSnapshotFromStats(stats) {
    if (!stats || !stats.preview_lines) return '';
    const nl = (stats.detected_newline || '').includes('CRLF')
        ? '\r\n'
        : (stats.detected_newline || '').includes('CR (') || stats.detected_newline === 'CR'
            ? '\r'
            : '\n';
    let text = stats.preview_lines.map((p) => p[1]).join(nl);
    const includeTrailing = Boolean(document.getElementById('opt-editor')?.checked);
    if (stats.ends_with_newline && !includeTrailing && stats.preview_lines.length > 0) {
        text += nl;
    }
    return text;
}

function renderStats(stats) {
    cleanupBinaryAndVisualState();
    currentStats = stats;
    isFileDirty = false;
    setHidden(document.getElementById('btn-save-file'), true);
    setHidden(document.getElementById('btn-revert-file'), true);

    const previewBtn = document.getElementById('btn-visual-preview');
    const canVisual = Boolean(stats && !stats.is_binary && isVisualDiagramFile(stats.filename));
    isVisualPreview = Boolean(canVisual && isDiagramExtension(getFileExtClientSide(stats.filename)));
    if (previewBtn) {
        setHidden(previewBtn, !canVisual);
        previewBtn.classList.toggle('active', isVisualPreview);
        previewBtn.setAttribute('aria-pressed', isVisualPreview ? 'true' : 'false');
    }
    if ((stats.is_binary || isVisualPreview) && isEditorMode) {
        setEditorUiState(false);
    }

    updateMetricCardsFromStats(stats);

    const truncBanner = document.getElementById('preview-truncated-banner');
    if (truncBanner) {
        if (stats.preview_truncated) {
            setHidden(truncBanner, false);
            truncBanner.innerText = `Large file mode: showing the first ${(stats.total_preview_count || 0).toLocaleString()} of ${(stats.total_lines || 0).toLocaleString()} lines. All line metrics are exact; editing is disabled to prevent truncation.`;
        } else {
            setHidden(truncBanner, true);
            truncBanner.innerText = '';
        }
    }

    if (stats.preview_truncated && isEditorMode) {
        setEditorUiState(false);
    }

    const gotoInput = document.getElementById('goto-line-input');
    if (gotoInput) {
        gotoInput.value = '';
        gotoInput.max = stats.total_lines;
        gotoInput.placeholder = stats.total_lines > 0 ? `1-${stats.total_lines}` : 'Line #';
    }

    currentEmptyLineIndex = -1;
    if (!isEditorMode) {
        renderPreviewLines();
    }

    if (currentStats && currentStats.preview_lines) {
        originalFileSnapshot = buildSnapshotFromStats(currentStats);
        const textarea = document.getElementById('editor-textarea');
        if (textarea) {
            textarea.value = originalFileSnapshot;
            updateEditorGutter();
        }
    }
}

function onSearchInput() {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => {
        searchQuery = (document.getElementById('viewer-search')?.value || '').toLowerCase().trim();
        renderPreviewLines();
    }, 120);
}

function setLineFilter(filterType, btn) {
    activeLineFilter = filterType;
    document.querySelectorAll('.filter-pills .pill-btn').forEach((b) => b.classList.remove('active'));
    if (btn) btn.classList.add('active');
    currentEmptyLineIndex = -1;
    renderPreviewLines();
}

function toggleLineWrap(skipSave = false) {
    isWrapped = !isWrapped;
    const container = document.getElementById('preview-lines');
    const textarea = document.getElementById('editor-textarea');
    const btn = document.getElementById('btn-wrap-lines');
    if (isWrapped) {
        if (container) container.classList.add('wrap-lines');
        if (textarea) {
            textarea.classList.add('wrap-lines');
            textarea.setAttribute('wrap', 'soft');
        }
        if (btn) {
            btn.classList.add('active');
            btn.setAttribute('aria-pressed', 'true');
        }
    } else {
        if (container) container.classList.remove('wrap-lines');
        if (textarea) {
            textarea.classList.remove('wrap-lines');
            textarea.setAttribute('wrap', 'off');
        }
        if (btn) {
            btn.classList.remove('active');
            btn.setAttribute('aria-pressed', 'false');
        }
    }
    const sw = document.getElementById('setting-wrap-lines');
    if (sw) sw.checked = isWrapped;
    if (!skipSave) saveUserPreferences();
}

function buildFindRegex(query, caseSensitive, useRegex) {
    if (!query) return null;
    const flags = caseSensitive ? 'g' : 'gi';
    const pattern = useRegex ? query : escapeRegex(query);
    return new RegExp(pattern, flags);
}

function highlightRawText(content, query, caseSensitive, useRegex) {
    if (!query) return escapeHtml(content);
    let regex;
    try {
        regex = buildFindRegex(query, caseSensitive, useRegex);
    } catch (_) {
        return escapeHtml(content);
    }
    if (!regex) return escapeHtml(content);

    let out = '';
    let lastIndex = 0;
    let match;
    while ((match = regex.exec(content)) !== null) {
        if (match[0].length === 0) {
            if (regex.lastIndex >= content.length) break;
            regex.lastIndex++;
            continue;
        }
        out += escapeHtml(content.slice(lastIndex, match.index));
        out += `<span class="highlight-match">${escapeHtml(match[0])}</span>`;
        lastIndex = match.index + match[0].length;
    }
    out += escapeHtml(content.slice(lastIndex));
    return out;
}

function buildLineRowHtml(item) {
    const [idx, content, type] = item;
    const isEmpty = type === 'empty' || type === 'whitespace';
    const emptyClass = isEmpty ? ' line-is-empty' : type === 'comment' ? ' line-is-comment' : '';
    let contentHtml = '';

    if (type === 'empty') {
        contentHtml = '<span class="empty-tag">↵ [empty line]</span>';
    } else if (type === 'whitespace') {
        contentHtml = `${escapeHtml(content)} <span class="whitespace-tag">· [whitespace only]</span>`;
    } else {
        const activeQuery = searchQuery || findWidgetTerm || '';
        const useCase = searchQuery ? false : findCaseSensitive;
        const useRe = searchQuery ? false : findUseRegex;
        contentHtml = highlightRawText(content, activeQuery, useCase, useRe);
    }

    return `<div class="code-line${emptyClass}" id="line-row-${idx}" data-line="${idx}"><span class="line-num" title="Click to copy ${escapeHtml(currentStats?.filename || 'file')}:${idx}">${idx}</span><span class="line-content">${contentHtml}</span></div>`;
}

function renderPreviewLines() {
    cleanupAudioVisualizer();
    const container = document.getElementById('preview-lines');
    if (!container) return;

    if (!currentStats) {
        showFileEmptyDropzone();
        return;
    }

    if (currentStats.is_binary) {
        loadAndRenderBinaryInspector();
        return;
    }

    if (isVisualPreview && isVisualDiagramFile(currentStats.filename)) {
        renderVisualPreview();
        return;
    }

    revokeActiveBlobUrl();

    if (!currentStats.preview_lines || !currentStats.preview_lines.length) {
        container.classList.add('has-lines');
        setHidden(container, false);
        container.innerHTML = '<div class="viewer-empty-msg">Empty file (0 lines)</div>';
        const sc = document.getElementById('search-count');
        if (sc) sc.innerText = '';
        renderedLineCount = 0;
        filteredLinesCache = [];
        return;
    }

    container.classList.add('has-lines');
    setHidden(container, false);
    const totalLines = currentStats.preview_lines.length;
    filteredLinesCache = [];
    let matchCount = 0;
    const query = searchQuery || '';

    for (let i = 0; i < totalLines; i++) {
        const item = currentStats.preview_lines[i];
        const [, content, type] = item;
        const isEmpty = type === 'empty' || type === 'whitespace';
        if (activeLineFilter === 'empty' && !isEmpty) continue;
        if (activeLineFilter === 'content' && isEmpty) continue;

        if (query) {
            if (content.toLowerCase().includes(query)) {
                matchCount++;
                filteredLinesCache.push(item);
            }
        } else {
            filteredLinesCache.push(item);
        }
    }

    const sc = document.getElementById('search-count');
    if (sc) sc.innerText = query ? `${matchCount} match${matchCount === 1 ? '' : 'es'}` : '';

    if (filteredLinesCache.length === 0) {
        container.innerHTML = '<div class="viewer-empty-msg">No lines matching filter in displayed range</div>';
        renderedLineCount = 0;
        return;
    }

    const initialSlice = Math.min(RENDER_CHUNK, filteredLinesCache.length);
    const htmlArr = [];
    for (let i = 0; i < initialSlice; i++) {
        htmlArr.push(buildLineRowHtml(filteredLinesCache[i]));
    }

    if (filteredLinesCache.length > initialSlice) {
        htmlArr.push(`
            <div id="preview-scroll-sentinel" class="scroll-sentinel">
                <span class="scroll-sentinel-text">Showing 1 - ${initialSlice.toLocaleString()} of ${filteredLinesCache.length.toLocaleString()} lines (Scroll down to stream more)</span>
                <button type="button" class="btn btn-secondary btn-sm" data-load-more-lines="500">+ Load Next 500</button>
            </div>
        `);
    }

    container.innerHTML = htmlArr.join('');
    renderedLineCount = initialSlice;
    setupSentinelObserver();
}

function appendNextLinesChunk(count = 500) {
    const container = document.getElementById('preview-lines');
    if (!container || renderedLineCount >= filteredLinesCache.length) return;

    const sentinel = document.getElementById('preview-scroll-sentinel');
    if (sentinel) sentinel.remove();

    const nextLimit = Math.min(renderedLineCount + count, filteredLinesCache.length);
    const htmlArr = [];
    for (let i = renderedLineCount; i < nextLimit; i++) {
        htmlArr.push(buildLineRowHtml(filteredLinesCache[i]));
    }
    renderedLineCount = nextLimit;

    if (renderedLineCount < filteredLinesCache.length) {
        htmlArr.push(`
            <div id="preview-scroll-sentinel" class="scroll-sentinel">
                <span class="scroll-sentinel-text">Showing 1 - ${renderedLineCount.toLocaleString()} of ${filteredLinesCache.length.toLocaleString()} lines (Scroll down to stream more)</span>
                <button type="button" class="btn btn-secondary btn-sm" data-load-more-lines="500">+ Load Next 500</button>
            </div>
        `);
    }

    container.insertAdjacentHTML('beforeend', htmlArr.join(''));
    setupSentinelObserver();
}

function setupSentinelObserver() {
    if (sentinelObserver) {
        sentinelObserver.disconnect();
        sentinelObserver = null;
    }
    const sentinel = document.getElementById('preview-scroll-sentinel');
    const container = document.getElementById('preview-lines');
    if (!sentinel || !container) return;

    sentinelObserver = new IntersectionObserver(
        (entries) => {
            if (entries[0] && entries[0].isIntersecting) {
                appendNextLinesChunk(500);
            }
        },
        {
            root: container,
            rootMargin: '300px',
        }
    );
    sentinelObserver.observe(sentinel);
}

function setEditorUiState(enabled) {
    isEditorMode = enabled;
    const viewContainer = document.getElementById('preview-lines');
    const editorContainer = document.getElementById('editor-container');
    const toggleBtn = document.getElementById('btn-toggle-editor');
    const editLbl = document.getElementById('edit-mode-lbl');
    if (isEditorMode) {
        setHidden(viewContainer, true);
        setHidden(editorContainer, false);
        toggleBtn.classList.add('active');
        toggleBtn.setAttribute('aria-pressed', 'true');
        if (editLbl) editLbl.innerText = 'View';
    } else {
        setHidden(viewContainer, false);
        setHidden(editorContainer, true);
        toggleBtn.classList.remove('active');
        toggleBtn.setAttribute('aria-pressed', 'false');
        if (editLbl) editLbl.innerText = 'Edit';
    }
}

function toggleEditorMode() {
    if (!currentStats) {
        showToast('Please open or drop a file first');
        return;
    }
    if (!isEditorMode && currentStats.preview_truncated) {
        showToast('Files over 200,000 lines are read-only in the inspector');
        return;
    }
    if (!isEditorMode && currentStats.is_binary) {
        showToast('Binary files cannot be edited in text mode');
        return;
    }

    if (!isEditorMode && isVisualPreview) {
        isVisualPreview = false;
        const previewBtn = document.getElementById('btn-visual-preview');
        if (previewBtn) {
            previewBtn.classList.remove('active');
            previewBtn.setAttribute('aria-pressed', 'false');
        }
    }

    setEditorUiState(!isEditorMode);
    const saveBtn = document.getElementById('btn-save-file');
    const revertBtn = document.getElementById('btn-revert-file');

    if (isEditorMode) {
        const textarea = document.getElementById('editor-textarea');
        if (!originalFileSnapshot && currentStats && currentStats.preview_lines) {
            originalFileSnapshot = buildSnapshotFromStats(currentStats);
            textarea.value = originalFileSnapshot;
        }
        updateEditorGutter();
        if (isFileDirty) {
            setHidden(saveBtn, false);
            setHidden(revertBtn, false);
        }
        textarea.focus();
    } else if (isFileDirty) {
        const val = document.getElementById('editor-textarea').value;
        const updatedStats = countTextContentClientSide(
            currentStats.filename || 'Edited File',
            val,
            new Blob([val]).size,
            true
        );
        updatedStats.abs_path = currentStats.abs_path;
        updatedStats.path = currentStats.path;
        currentStats = updatedStats;
        updateMetricCardsFromStats(currentStats);
        renderPreviewLines();
    }
}

function updateEditorGutter() {
    const textarea = document.getElementById('editor-textarea');
    const gutter = document.getElementById('editor-gutter');
    if (!textarea || !gutter) return;

    const lineCount = (textarea.value.match(/\n/g) || []).length + 1;
    let numbers = '';
    for (let i = 1; i <= lineCount; i++) {
        numbers += i + '\n';
    }
    gutter.textContent = numbers;
}

function syncEditorScroll() {
    const textarea = document.getElementById('editor-textarea');
    const gutter = document.getElementById('editor-gutter');
    if (textarea && gutter) {
        gutter.scrollTop = textarea.scrollTop;
    }
}

function onEditorInput() {
    const textarea = document.getElementById('editor-textarea');
    const val = textarea ? textarea.value : '';
    isFileDirty = val !== originalFileSnapshot;
    setHidden(document.getElementById('btn-save-file'), !isFileDirty);
    setHidden(document.getElementById('btn-revert-file'), !isFileDirty);

    updateEditorGutter();

    clearTimeout(editorDebounceTimer);
    editorDebounceTimer = setTimeout(() => {
        const s = countTextContentClientSide(
            currentStats ? currentStats.filename : 'File',
            val,
            new Blob([val]).size,
            false
        );
        updateMetricCardsFromStats(s);
    }, 100);
}

function saveCurrentFile() {
    const textarea = document.getElementById('editor-textarea');
    if (!textarea) return;
    const content = textarea.value;

    if (currentPath) {
        apiCall('save-file-content', { path: currentPath, content })
            .then(() => {
                originalFileSnapshot = content;
                isFileDirty = false;
                setHidden(document.getElementById('btn-save-file'), true);
                setHidden(document.getElementById('btn-revert-file'), true);
                showToast('File saved successfully!');
                countFromPath(currentPath);
            })
            .catch((err) => {
                showToast('Save failed: ' + err);
            });
    } else {
        const filename = currentStats && currentStats.filename ? currentStats.filename : 'linecounter_file.txt';
        exportTextViaDialog(filename, 'Text File', ['txt'], content, () => {
            originalFileSnapshot = content;
            isFileDirty = false;
            setHidden(document.getElementById('btn-save-file'), true);
            setHidden(document.getElementById('btn-revert-file'), true);
            showToast('File exported and saved!');
        });
    }
}

function revertCurrentFile() {
    const textarea = document.getElementById('editor-textarea');
    if (!textarea) return;
    textarea.value = originalFileSnapshot;
    isFileDirty = false;
    updateEditorGutter();
    setHidden(document.getElementById('btn-save-file'), true);
    setHidden(document.getElementById('btn-revert-file'), true);
    if (currentPath) {
        countFromPath(currentPath);
    } else if (currentFile) {
        handleFilePicked(currentFile);
    }
    showToast('Reverted all changes to original');
}

function transformText(rawText, action) {
    const hadCrlf = rawText.includes('\r\n');
    const norm = rawText.replace(/\r\n|\r/g, '\n');
    const lines = norm.split('\n');
    let result = norm;
    let msg = 'Applied transform';

    if (action === 'strip-empty') {
        const kept = lines.filter((l) => l.trim().length > 0);
        const removed = lines.length - kept.length;
        result = kept.join('\n');
        msg = `Removed ${removed.toLocaleString()} empty line${removed === 1 ? '' : 's'}`;
    } else if (action === 'collapse-blank') {
        const kept = [];
        let prevBlank = false;
        for (const l of lines) {
            const isBlank = l.trim().length === 0;
            if (isBlank && prevBlank) continue;
            kept.push(l);
            prevBlank = isBlank;
        }
        const removed = lines.length - kept.length;
        result = kept.join('\n');
        msg = `Collapsed ${removed.toLocaleString()} extra blank line${removed === 1 ? '' : 's'}`;
    } else if (action === 'trim-trailing') {
        let changed = 0;
        const trimmed = lines.map((l) => {
            const next = l.replace(/[ \t]+$/, '');
            if (next !== l) changed++;
            return next;
        });
        result = trimmed.join('\n');
        msg = `Trimmed trailing whitespace on ${changed.toLocaleString()} line${changed === 1 ? '' : 's'}`;
    } else if (action === 'dedupe-lines') {
        const seen = new Set();
        const kept = [];
        for (const l of lines) {
            if (!seen.has(l)) {
                seen.add(l);
                kept.push(l);
            }
        }
        const removed = lines.length - kept.length;
        result = kept.join('\n');
        msg = `Removed ${removed.toLocaleString()} duplicate line${removed === 1 ? '' : 's'}`;
    } else if (action === 'sort-asc') {
        const sorted = lines.slice().sort((a, b) => a.localeCompare(b));
        result = sorted.join('\n');
        msg = `Sorted ${sorted.length.toLocaleString()} lines A → Z`;
    } else if (action === 'to-lf') {
        result = norm;
        msg = 'Converted line endings to LF (\\n)';
        return { text: result, msg };
    } else if (action === 'to-crlf') {
        result = norm.replace(/\n/g, '\r\n');
        msg = 'Converted line endings to CRLF (\\r\\n)';
        return { text: result, msg };
    }

    if (hadCrlf) {
        result = result.replace(/\n/g, '\r\n');
    }
    return { text: result, msg };
}

function applyTextTransform(target, action) {
    if (target === 'live') {
        const liveArea = document.getElementById('live-textarea');
        if (!liveArea) return;
        if (!liveArea.value) {
            showToast('Paste or type text first');
            return;
        }
        const { text, msg } = transformText(liveArea.value, action);
        liveArea.value = text;
        updateLiveStats();
        showToast(msg);
        return;
    }

    if (!currentStats) {
        showToast('Please open or drop a file first');
        return;
    }
    if (currentStats.preview_truncated) {
        showToast('Files over 200,000 lines are read-only in the inspector');
        return;
    }
    if (currentStats.is_binary) {
        showToast('Binary files cannot be transformed');
        return;
    }

    if (!isEditorMode) {
        toggleEditorMode();
        if (!isEditorMode) return;
    }
    const textarea = document.getElementById('editor-textarea');
    if (!textarea) return;

    const { text, msg } = transformText(textarea.value, action);
    textarea.value = text;
    onEditorInput();
    showToast(msg + ' (Unsaved — click Save or Revert)');
}

// Find & Replace
function toggleFindCase() {
    findCaseSensitive = !findCaseSensitive;
    const btn = document.getElementById('find-widget-case');
    if (btn) {
        btn.classList.toggle('active', findCaseSensitive);
        btn.setAttribute('aria-pressed', findCaseSensitive ? 'true' : 'false');
    }
    onFindWidgetInput();
}

function toggleFindRegex() {
    findUseRegex = !findUseRegex;
    const btn = document.getElementById('find-widget-regex');
    if (btn) {
        btn.classList.toggle('active', findUseRegex);
        btn.setAttribute('aria-pressed', findUseRegex ? 'true' : 'false');
    }
    onFindWidgetInput();
}

function openFindWidget(withReplace = false) {
    const card = document.getElementById('find-replace-card');
    const replaceRow = document.getElementById('find-row-replace');
    const toggleBtn = document.getElementById('find-widget-toggle-replace');
    if (!card) return;

    setHidden(card, false);
    if (withReplace) {
        setHidden(replaceRow, false);
        if (toggleBtn) {
            toggleBtn.classList.add('active');
            toggleBtn.setAttribute('aria-expanded', 'true');
        }
    }

    const inp = document.getElementById('find-widget-input');
    if (inp) {
        inp.focus();
        inp.select();
        onFindWidgetInput();
    }
}

function closeFindWidget() {
    setHidden(document.getElementById('find-replace-card'), true);
    const inp = document.getElementById('find-widget-input');
    if (inp) inp.classList.remove('find-widget-input-error');
    findWidgetTerm = '';
    findMatches = [];
    currentFindIndex = -1;
    if (!isEditorMode) {
        renderPreviewLines();
    }
}

function toggleReplaceRow() {
    const row = document.getElementById('find-row-replace');
    const btn = document.getElementById('find-widget-toggle-replace');
    if (!row) return;
    const isHidden = row.classList.contains('is-hidden');
    setHidden(row, !isHidden);
    if (btn) {
        btn.classList.toggle('active', isHidden);
        btn.setAttribute('aria-expanded', isHidden ? 'true' : 'false');
    }
    if (isHidden) {
        document.getElementById('replace-widget-input')?.focus();
    }
}

function onFindWidgetInput() {
    const inp = document.getElementById('find-widget-input');
    const countLbl = document.getElementById('find-widget-count');
    const val = inp ? inp.value : '';
    findWidgetTerm = val;
    findMatches = [];
    currentFindIndex = -1;
    if (inp) inp.classList.remove('find-widget-input-error');

    if (!val) {
        if (countLbl) countLbl.innerText = '0 of 0';
        if (!isEditorMode) renderPreviewLines();
        return;
    }

    let regex = null;
    try {
        regex = buildFindRegex(val, findCaseSensitive, findUseRegex);
    } catch (_) {
        if (inp) inp.classList.add('find-widget-input-error');
        if (countLbl) countLbl.innerText = 'Invalid regex';
        return;
    }

    if (isEditorMode) {
        const textarea = document.getElementById('editor-textarea');
        if (!textarea || !regex) return;
        const text = textarea.value;
        let match;
        while ((match = regex.exec(text)) !== null) {
            if (match[0].length === 0) {
                if (regex.lastIndex >= text.length) break;
                regex.lastIndex++;
                continue;
            }
            findMatches.push({ start: match.index, end: match.index + match[0].length });
        }
    } else {
        if (currentStats && currentStats.preview_lines && regex) {
            for (let i = 0; i < currentStats.preview_lines.length; i++) {
                const item = currentStats.preview_lines[i];
                regex.lastIndex = 0;
                if (regex.test(item[1])) {
                    findMatches.push({ lineNum: item[0], lineIndex: i });
                }
            }
        }
        renderPreviewLines();
    }

    if (findMatches.length > 0) {
        currentFindIndex = 0;
        if (countLbl) countLbl.innerText = `1 of ${findMatches.length}`;
        highlightCurrentFindMatch();
    } else {
        if (countLbl) countLbl.innerText = '0 of 0';
    }
}

function findNavigate(direction) {
    if (!findMatches.length) return;
    if (direction === 1) {
        currentFindIndex = (currentFindIndex + 1) % findMatches.length;
    } else {
        currentFindIndex = (currentFindIndex - 1 + findMatches.length) % findMatches.length;
    }
    document.getElementById('find-widget-count').innerText = `${currentFindIndex + 1} of ${findMatches.length}`;
    highlightCurrentFindMatch();
}

function highlightCurrentFindMatch() {
    if (currentFindIndex < 0 || currentFindIndex >= findMatches.length) return;
    const match = findMatches[currentFindIndex];

    if (isEditorMode) {
        const textarea = document.getElementById('editor-textarea');
        if (!textarea) return;
        textarea.focus();
        textarea.setSelectionRange(match.start, match.end);
        const fullText = textarea.value;
        const linesBefore = (fullText.substring(0, match.start).match(/\n/g) || []).length;
        const lineHeight = parseFloat(getComputedStyle(textarea).lineHeight) || 21.76;
        textarea.scrollTop = Math.max(0, linesBefore * lineHeight - 100);
    } else {
        goToLine(match.lineNum);
    }
}

function handleFindKeydown(e) {
    if (e.key === 'Enter') {
        e.preventDefault();
        findNavigate(e.shiftKey ? -1 : 1);
    } else if (e.key === 'Escape') {
        closeFindWidget();
    }
}

function executeReplaceOne() {
    const repVal = document.getElementById('replace-widget-input')?.value || '';
    if (!findWidgetTerm) return;

    if (!isEditorMode) {
        toggleEditorMode();
        if (!isEditorMode) return;
        onFindWidgetInput();
    }

    const textarea = document.getElementById('editor-textarea');
    if (!textarea) return;

    if (currentFindIndex >= 0 && currentFindIndex < findMatches.length) {
        const m = findMatches[currentFindIndex];
        if (typeof m.start === 'number') {
            const before = textarea.value.substring(0, m.start);
            const matchedSlice = textarea.value.substring(m.start, m.end);
            const after = textarea.value.substring(m.end);
            let replacement = repVal;
            if (findUseRegex) {
                try {
                    const singleRe = new RegExp(findWidgetTerm, findCaseSensitive ? '' : 'i');
                    replacement = matchedSlice.replace(singleRe, repVal);
                } catch (_) {
                    showToast('Invalid regular expression');
                    return;
                }
            }
            textarea.value = before + replacement + after;
            onEditorInput();
            onFindWidgetInput();
        }
    } else {
        onFindWidgetInput();
        if (findMatches.length && typeof findMatches[0].start === 'number') {
            executeReplaceOne();
        }
    }
}

function executeReplaceAll() {
    const repVal = document.getElementById('replace-widget-input')?.value || '';
    if (!findWidgetTerm) return;

    if (!isEditorMode) {
        toggleEditorMode();
        if (!isEditorMode) return;
    }

    const textarea = document.getElementById('editor-textarea');
    if (!textarea) return;

    let regex;
    try {
        regex = buildFindRegex(findWidgetTerm, findCaseSensitive, findUseRegex);
    } catch (_) {
        showToast('Invalid regular expression');
        return;
    }
    const matchesCount = (textarea.value.match(regex) || []).length;
    if (matchesCount === 0) {
        showToast('No matches found to replace');
        return;
    }

    textarea.value = findUseRegex
        ? textarea.value.replace(regex, repVal)
        : textarea.value.replace(regex, () => repVal);
    onEditorInput();
    onFindWidgetInput();
    showToast(`Replaced ${matchesCount} occurrence${matchesCount === 1 ? '' : 's'}!`);
}

function jumpToEmptyLine(direction = 1) {
    if (!currentStats || !currentStats.preview_lines || !currentStats.preview_lines.length) {
        showToast('No file currently loaded');
        return;
    }

    if (isEditorMode) {
        const textarea = document.getElementById('editor-textarea');
        if (!textarea) return;
        const treatWs = Boolean(document.getElementById('opt-ws')?.checked);
        const lines = textarea.value.split(/\r\n|\r|\n/);
        const emptyLineNums = [];
        for (let i = 0; i < lines.length; i++) {
            if (lines[i].length === 0 || (treatWs && /^\s+$/.test(lines[i]))) {
                emptyLineNums.push(i + 1);
            }
        }
        if (!emptyLineNums.length) {
            showToast('No empty lines found');
            return;
        }
        currentEmptyLineIndex =
            direction === 1
                ? (currentEmptyLineIndex + 1) % emptyLineNums.length
                : (currentEmptyLineIndex - 1 + emptyLineNums.length) % emptyLineNums.length;
        const lineNum = emptyLineNums[currentEmptyLineIndex];
        const lineHeight = parseFloat(getComputedStyle(textarea).lineHeight) || 21.76;
        textarea.scrollTop = Math.max(0, (lineNum - 1) * lineHeight - 100);
        showToast(`Empty line ${currentEmptyLineIndex + 1} of ${emptyLineNums.length} (Line #${lineNum})`);
        return;
    }

    const sourceList = filteredLinesCache.length ? filteredLinesCache : currentStats.preview_lines;
    const emptyItems = sourceList.filter(([, , type]) => type === 'empty' || type === 'whitespace');
    if (!emptyItems.length) {
        showToast('No empty lines found in current view');
        return;
    }

    currentEmptyLineIndex =
        direction === 1
            ? (currentEmptyLineIndex + 1) % emptyItems.length
            : (currentEmptyLineIndex - 1 + emptyItems.length) % emptyItems.length;

    const lineNum = emptyItems[currentEmptyLineIndex][0];
    goToLine(lineNum, true);
    showToast(`Empty line ${currentEmptyLineIndex + 1} of ${emptyItems.length} (Line #${lineNum})`);
}

function copyCleanedContent() {
    if (isEditorMode) {
        const val = document.getElementById('editor-textarea')?.value || '';
        if (!val) {
            showToast('No content to clean');
            return;
        }
        const s = countTextContentClientSide(currentStats?.filename || 'File', val, undefined, true);
        const cleaned = s.preview_lines
            .filter(([, , type]) => type === 'content' || type === 'comment')
            .map(([, text]) => text)
            .join('\n');
        navigator.clipboard
            .writeText(cleaned)
            .then(() => showToast(`Copied text with ${(s.empty_lines || 0).toLocaleString()} empty lines stripped!`))
            .catch(() => showToast('Could not copy to clipboard'));
        return;
    }

    if (!currentStats || !currentStats.preview_lines || !currentStats.preview_lines.length) {
        showToast('No content to clean');
        return;
    }
    const contentOnly = currentStats.preview_lines
        .filter(([, , type]) => type === 'content' || type === 'comment')
        .map(([, text]) => text)
        .join('\n');

    navigator.clipboard
        .writeText(contentOnly)
        .then(() => {
            const stripped = currentStats.empty_lines || 0;
            showToast(`Copied text with ${stripped.toLocaleString()} empty lines stripped!`);
        })
        .catch(() => showToast('Could not copy to clipboard'));
}

function jumpToLongestLine() {
    if (!currentStats) return;
    const lineNum = currentStats.max_line_num;
    if (!lineNum) {
        showToast('No line data available');
        return;
    }
    goToLine(lineNum);
    showToast(`Jumped to longest line (#${lineNum}): ${currentStats.max_line_len.toLocaleString()} chars`);
}

function focusGoToInput() {
    switchTab('file');
    const inp = document.getElementById('goto-line-input');
    if (inp) {
        inp.focus();
        inp.select();
    }
}

function executeGoToLine() {
    if (!currentStats || !currentStats.total_lines) {
        showToast('No file currently loaded');
        return;
    }
    const inp = document.getElementById('goto-line-input');
    const val = inp ? inp.value.trim() : '';
    if (!val) {
        if (inp) inp.focus();
        showToast(`Type a line number (1 - ${currentStats.total_lines.toLocaleString()})`);
        return;
    }
    const num = parseInt(val, 10);
    if (Number.isNaN(num) || num < 1 || num > currentStats.total_lines) {
        showToast(`Line must be between 1 and ${currentStats.total_lines.toLocaleString()}`);
        if (inp) inp.select();
        return;
    }
    goToLine(num);
}

function goToLine(lineNum, silentToast = false) {
    if (isEditorMode) {
        const textarea = document.getElementById('editor-textarea');
        if (textarea) {
            const lineHeight = parseFloat(getComputedStyle(textarea).lineHeight) || 21.76;
            textarea.scrollTop = Math.max(0, (lineNum - 1) * lineHeight - 100);
            if (!silentToast) showToast(`Jumped to line #${lineNum}`);
        }
        return;
    }

    if (activeLineFilter !== 'all' && !silentToast) {
        const allBtn = document.getElementById('filter-all-btn');
        if (allBtn) setLineFilter('all', allBtn);
    }

    const inp = document.getElementById('goto-line-input');
    if (inp && String(inp.value).trim() !== String(lineNum)) {
        inp.value = lineNum;
    }

    let target = document.getElementById('line-row-' + lineNum);
    if (!target && filteredLinesCache.length > 0) {
        const idx = filteredLinesCache.findIndex((item) => item[0] === lineNum);
        if (idx !== -1 && idx >= renderedLineCount) {
            appendNextLinesChunk(idx + 50 - renderedLineCount);
            target = document.getElementById('line-row-' + lineNum);
        }
    }

    if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.classList.remove('flash-empty-highlight');
        void target.offsetWidth;
        target.classList.add('flash-empty-highlight');
        if (!silentToast) showToast(`Jumped to line #${lineNum}`);
    } else if (!silentToast) {
        showToast(`Line #${lineNum} not found in current view`);
    }
}

// Live Paste

function copyStatsSummary() {
    if (!currentStats) return;
    const s = currentStats;
    const code = s.code_lines ?? Math.max(0, (s.content_lines || 0) - (s.comment_lines || 0));
    const comments = s.comment_lines ?? 0;
    const txt = `LineCounter Report: ${s.filename || 'File'} [${s.language || 'Text'}]
Total Lines: ${s.total_lines.toLocaleString()} (Empty lines included)
Empty Lines: ${s.empty_lines.toLocaleString()} (Pure: ${s.pure_empty_lines}, Whitespace: ${s.whitespace_only_lines})
Content Lines: ${s.content_lines.toLocaleString()} (Code: ${code.toLocaleString()}, Comments: ${comments.toLocaleString()})
Size: ${s.file_size_formatted}
Words: ${s.word_count.toLocaleString()} | Chars: ${s.char_count.toLocaleString()}`;
    navigator.clipboard
        .writeText(txt)
        .then(() => showToast('Summary copied!'))
        .catch(() => showToast('Could not copy'));
}

function copyStatsMarkdown() {
    if (!currentStats) return;
    const s = currentStats;
    const code = s.code_lines ?? Math.max(0, (s.content_lines || 0) - (s.comment_lines || 0));
    const comments = s.comment_lines ?? 0;
    const md = `### 📄 LineCounter: ${escapeMarkdownCell(s.filename || 'File')}

| Metric | Count |
| :--- | :--- |
| **Language** | ${escapeMarkdownCell(s.language || 'Text')} |
| **Total Lines** | ${s.total_lines.toLocaleString()} |
| **Empty Lines** | ${s.empty_lines.toLocaleString()} |
| **Content Lines** | ${s.content_lines.toLocaleString()} |
| **Code / Comments** | ${code.toLocaleString()} / ${comments.toLocaleString()} |
| **File Size** | ${s.file_size_formatted} |
| **Word Count** | ${s.word_count.toLocaleString()} |
`;
    navigator.clipboard
        .writeText(md)
        .then(() => showToast('Markdown copied!'))
        .catch(() => showToast('Could not copy'));
}

