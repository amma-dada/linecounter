'use strict';

function returnToBatchScanner() {
    switchTab('batch');
}


function recalculateBatchOnRecursiveChange() {
    saveUserPreferences();
    if (currentBatchDir) {
        scanPathFolder(currentBatchDir, true);
    }
}


function updateLiveStats() {
    const textarea = document.getElementById('live-textarea');
    if (!textarea) return;
    const s = countTextContentClientSide('Pasted Text', textarea.value, new Blob([textarea.value]).size, false);

    document.getElementById('p-total').innerText = Number(s.total_lines).toLocaleString();
    document.getElementById('p-empty').innerText = Number(s.empty_lines).toLocaleString();
    document.getElementById('p-content').innerText = Number(s.content_lines).toLocaleString();
    document.getElementById('p-empty-pct').innerText = `${s.empty_pct}%`;
    document.getElementById('p-content-pct').innerText = `${s.content_pct}%`;
    document.getElementById('p-empty-sub').innerText = `Pure: ${s.pure_empty_lines} • Whitespace: ${s.whitespace_only_lines}`;
    document.getElementById('p-ending').innerText = s.detected_newline;
    document.getElementById('p-words').innerText = `${Number(s.word_count).toLocaleString()}w • ${Number(s.char_count).toLocaleString()}c`;
}

function pasteFromClipboard() {
    navigator.clipboard
        .readText()
        .then((txt) => {
            document.getElementById('live-textarea').value = txt;
            updateLiveStats();
        })
        .catch(() => showToast('Could not access clipboard'));
}

function copyLiveCleaned() {
    const text = document.getElementById('live-textarea')?.value || '';
    if (!text) {
        showToast('Nothing to clean');
        return;
    }
    const s = countTextContentClientSide('Pasted Text', text, undefined, true);
    const cleaned = s.preview_lines
        .filter(([, , t]) => t === 'content' || t === 'comment')
        .map(([, line]) => line)
        .join('\n');
    navigator.clipboard
        .writeText(cleaned)
        .then(() => showToast(`Copied text with ${s.empty_lines.toLocaleString()} empty lines stripped!`))
        .catch(() => showToast('Could not copy to clipboard'));
}

function copyLiveSummary() {
    const text = document.getElementById('live-textarea')?.value || '';
    const s = countTextContentClientSide('Live Paste', text, undefined, false);
    const txt = `LineCounter Live Paste Summary\nTotal Lines: ${s.total_lines.toLocaleString()}\nEmpty Lines: ${s.empty_lines.toLocaleString()} (Pure: ${s.pure_empty_lines}, Whitespace: ${s.whitespace_only_lines})\nContent Lines: ${s.content_lines.toLocaleString()}\nWords: ${s.word_count.toLocaleString()} | Chars: ${s.char_count.toLocaleString()}`;
    navigator.clipboard
        .writeText(txt)
        .then(() => showToast('Live summary copied!'))
        .catch(() => showToast('Could not copy'));
}

function clearLiveEditor() {
    document.getElementById('live-textarea').value = '';
    updateLiveStats();
}

// Batch & Directory Scanner
function handleBatchFilesPicked(files) {
    currentBatchDir = null;
    currentBatchPaths = null;
    currentBatchSummary = null;
    updateBatchRefreshButton();
    processBatchFilesList(Array.from(files));
}

function handleBatchDirectoryPicked(files) {
    currentBatchDir = null;
    currentBatchPaths = null;
    currentBatchSummary = null;
    updateBatchRefreshButton();
    processBatchFilesList(Array.from(files));
}

function updateBatchRefreshButton() {
    const btn = document.getElementById('btn-refresh-batch');
    setHidden(btn, !(currentBatchDir || (currentBatchPaths && currentBatchPaths.length)));
}

function refreshCurrentBatch() {
    if (currentBatchDir) {
        scanPathFolder(currentBatchDir, true);
    } else if (currentBatchPaths && currentBatchPaths.length) {
        processBatchPathsDirectly(currentBatchPaths);
    }
}

function processBatchFilesList(files) {
    if (!files.length) return;
    switchTab('batch');
    const tbody = document.getElementById('batch-tbody');
    tbody.innerHTML = '<tr><td colspan="6" class="batch-status-cell">Processing files...</td></tr>';
    batchResults = [];
    let processed = 0;

    files.forEach((file) => {
        const displayName = file.webkitRelativePath || file.name;
        const reader = new FileReader();
        reader.onload = function (e) {
            const data = countTextContentClientSide(displayName, e.target.result, file.size, false);
            data.rel_path = displayName;
            batchResults.push(data);
            processed++;
            if (processed === files.length) {
                renderBatchResults(batchResults);
                showToast(`Processed ${batchResults.length} files!`);
            }
        };
        reader.onerror = function () {
            processed++;
            if (processed === files.length) {
                renderBatchResults(batchResults);
            }
        };
        reader.readAsText(file);
    });
}

function processBatchPathsDirectly(paths) {
    currentBatchDir = null;
    currentBatchPaths = Array.isArray(paths) ? paths.slice() : null;
    updateBatchRefreshButton();
    apiCall('batch-scan-paths', {
        paths,
        include_trailing_empty: document.getElementById('opt-editor').checked,
        treat_whitespace_as_empty: document.getElementById('opt-ws').checked,
    })
        .then(renderBatchResults)
        .catch((e) => showToast('Batch scan failed: ' + e));
}

function scanPathFolder(folderPathOverride, silent = false) {
    const folderPath = folderPathOverride || document.getElementById('dirpath-input').value.trim();
    if (!folderPath) return;

    currentBatchDir = folderPath;
    currentBatchPaths = null;
    updateBatchRefreshButton();

    const tbody = document.getElementById('batch-tbody');
    tbody.innerHTML = '<tr><td colspan="6" class="batch-status-cell">Scanning directory and all subdirectories...</td></tr>';
    batchResults = [];

    const skipBinaries = Boolean(document.getElementById('batch-hide-bin')?.checked);
    const customIgnores = getCustomIgnoresList();

    apiCall('scan-directory', {
        path: folderPath,
        recursive: document.getElementById('opt-recursive').checked,
        include_trailing_empty: document.getElementById('opt-editor').checked,
        treat_whitespace_as_empty: document.getElementById('opt-ws').checked,
        custom_ignores: customIgnores,
        ignored_dirs: ignoredFolders.slice(),
        skip_binaries: skipBinaries,
    })
        .then((data) => {
            if (data.error) {
                showToast('Scan Error: ' + data.error);
                tbody.innerHTML = `<tr><td colspan="6" class="batch-error-cell">Error: ${escapeHtml(data.error)}</td></tr>`;
                return;
            }
            addRecentEntry(STORAGE_KEYS.recentFolders, folderPath);
            renderBatchResults(data);
            if (!silent) {
                const fileCount = Array.isArray(data)
                    ? data.length
                    : data.total_files ?? (data.files ? data.files.length : 0);
                showToast(`Scanned ${Number(fileCount).toLocaleString()} files!`);
            }
        })
        .catch((e) => {
            showToast('Folder scan failed: ' + e);
            tbody.innerHTML = `<tr><td colspan="6" class="batch-error-cell">Scan failed: ${escapeHtml(String(e))}</td></tr>`;
        });
}

function setupSortableTableControls() {
    const table = document.getElementById('batch-table');
    if (!table) return;
    table.addEventListener('command', (event) => {
        if (event.command === '--sort' && event.source) {
            const col = event.source.dataset.sortCol;
            if (col) sortBatchTable(col);
        }
    });
    if (!('commandForElement' in HTMLButtonElement.prototype)) {
        for (const button of table.tHead.querySelectorAll('button[command="--sort"]')) {
            button.addEventListener('click', () => {
                const col = button.dataset.sortCol;
                if (col) sortBatchTable(col);
            });
        }
    }
}

function onBatchFilterChange() {
    batchSearchQuery = (document.getElementById('batch-filter-input')?.value || '').toLowerCase().trim();
    batchDisplayLimit = 300;
    renderFilteredBatchTable();
}

function setExtFilter(ext) {
    activeExtFilter = activeExtFilter === ext ? null : ext;
    batchDisplayLimit = 300;
    updateExtPillsUI();
    renderFilteredBatchTable();
}

function setLangFilter(lang) {
    activeLangFilter = activeLangFilter === lang ? null : lang;
    batchDisplayLimit = 300;
    updateLangChipsUI();
    renderFilteredBatchTable();
}

function updateExtPillsUI() {
    const pills = document.querySelectorAll('#batch-ext-pills .ext-pill');
    pills.forEach((p) => {
        if (!activeExtFilter && p.dataset.ext === 'all') p.classList.add('active');
        else if (p.dataset.ext === activeExtFilter) p.classList.add('active');
        else p.classList.remove('active');
    });
}

function updateLangChipsUI() {
    const chips = document.querySelectorAll('#batch-lang-chips .lang-chip');
    chips.forEach((c) => {
        if (!activeLangFilter && c.dataset.lang === 'all') c.classList.add('active');
        else if (c.dataset.lang === activeLangFilter) c.classList.add('active');
        else c.classList.remove('active');
    });
}

function computeLanguageBreakdownClientSide(files) {
    const map = new Map();
    let totalLinesAll = 0;
    for (const f of files) {
        if (f.is_binary) continue;
        const lang = f.language || detectLanguageClientSide(f.rel_path || f.filename || '');
        totalLinesAll += f.total_lines || 0;
        let entry = map.get(lang);
        if (!entry) {
            entry = { language: lang, files: 0, total_lines: 0, code_lines: 0, comment_lines: 0, empty_lines: 0, size_bytes: 0, pct: 0 };
            map.set(lang, entry);
        }
        entry.files += 1;
        entry.total_lines += f.total_lines || 0;
        entry.code_lines += f.code_lines || 0;
        entry.comment_lines += f.comment_lines || 0;
        entry.empty_lines += f.empty_lines || 0;
        entry.size_bytes += f.file_size_bytes || 0;
    }
    const list = Array.from(map.values());
    for (const item of list) {
        item.pct = totalLinesAll > 0 ? Math.round((item.total_lines / totalLinesAll) * 1000) / 10 : 0;
    }
    list.sort((a, b) => b.total_lines - a.total_lines || b.files - a.files || a.language.localeCompare(b.language));
    return list;
}

function renderLanguageBreakdown(files, summaryData) {
    const wrap = document.getElementById('batch-lang-bar-wrap');
    const bar = document.getElementById('batch-lang-bar');
    const chips = document.getElementById('batch-lang-chips');
    if (!wrap || !bar || !chips) return;

    const breakdown =
        summaryData && Array.isArray(summaryData.language_breakdown) && summaryData.language_breakdown.length
            ? summaryData.language_breakdown
            : computeLanguageBreakdownClientSide(files);

    if (!breakdown.length) {
        setHidden(wrap, true);
        bar.innerHTML = '';
        chips.innerHTML = '';
        return;
    }

    setHidden(wrap, false);
    const totalLines = breakdown.reduce((acc, l) => acc + (l.total_lines || 0), 0);

    bar.innerHTML = breakdown
        .filter((l) => (totalLines > 0 ? l.total_lines > 0 : l.files > 0))
        .map((l) => {
            const widthPct = totalLines > 0 ? (l.total_lines / totalLines) * 100 : 100 / breakdown.length;
            const color = getLangColor(l.language);
            return `<div class="lang-bar-seg" data-lang="${escapeHtml(l.language)}" style="width: ${widthPct.toFixed(2)}%; background: ${color};" title="${escapeHtml(l.language)}: ${Number(l.total_lines).toLocaleString()} lines (${l.pct}%) • ${l.files} files"></div>`;
        })
        .join('');

    const visibleChips = breakdown.slice(0, 8);
    const chipsHtml = [
        `<button type="button" class="lang-chip${!activeLangFilter ? ' active' : ''}" data-lang="all">All Languages</button>`,
    ];
    for (const l of visibleChips) {
        const color = getLangColor(l.language);
        const activeCls = activeLangFilter === l.language ? ' active' : '';
        chipsHtml.push(
            `<button type="button" class="lang-chip${activeCls}" data-lang="${escapeHtml(l.language)}" title="${l.files} files • ${Number(l.code_lines || 0).toLocaleString()} code • ${Number(l.comment_lines || 0).toLocaleString()} comments"><span class="lang-chip-dot" style="background: ${color};"></span>${escapeHtml(l.language)} <span class="lang-chip-pct">${l.pct}%</span></button>`
        );
    }
    chips.innerHTML = chipsHtml.join('');
}

function buildExtPills(files) {
    const container = document.getElementById('batch-ext-pills');
    if (!container) return;
    container.innerHTML = '';
    if (!files || !files.length) return;

    const counts = {};
    files.forEach((f) => {
        const name = f.rel_path || f.name || f.filename || '';
        const dotIdx = name.lastIndexOf('.');
        const ext = dotIdx !== -1 ? name.substring(dotIdx).toLowerCase() : 'no ext';
        counts[ext] = (counts[ext] || 0) + 1;
    });

    const sortedExts = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
    if (sortedExts.length <= 1) return;

    const allPill = document.createElement('button');
    allPill.type = 'button';
    allPill.className = 'ext-pill' + (!activeExtFilter ? ' active' : '');
    allPill.dataset.ext = 'all';
    allPill.innerText = `All (${files.length})`;
    container.appendChild(allPill);

    sortedExts.slice(0, 10).forEach((ext) => {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'ext-pill' + (activeExtFilter === ext ? ' active' : '');
        pill.dataset.ext = ext;
        pill.innerText = `${ext} (${counts[ext]})`;
        container.appendChild(pill);
    });
}

function sortBatchTable(column) {
    if (currentSortColumn === column) {
        currentSortAsc = !currentSortAsc;
    } else {
        currentSortColumn = column;
        currentSortAsc = column === 'name' || column === 'language';
    }
    updateSortIcons();
    batchDisplayLimit = 300;
    const filtered = renderFilteredBatchTable();
    const status = document.getElementById('batch-sort-status');
    if (status) {
        const direction = currentSortAsc ? 'ascending' : 'descending';
        status.textContent = `Sorted by ${column}, ${direction}, ${filtered.length} files`;
    }
}

function updateSortIcons() {
    const table = document.getElementById('batch-table');
    if (!table || !table.tHead || !table.tHead.rows[0]) return;
    for (const th of table.tHead.rows[0].cells) {
        const col = th.dataset.col;
        if (currentSortColumn && col === currentSortColumn) {
            th.setAttribute('aria-sort', currentSortAsc ? 'ascending' : 'descending');
        } else {
            th.removeAttribute('aria-sort');
        }
    }
}

function getFilteredSortedBatchFiles() {
    let filtered = batchResults.slice();
    const hideBin = Boolean(document.getElementById('batch-hide-bin')?.checked);
    if (hideBin) {
        filtered = filtered.filter((f) => !f.is_binary);
    }

    if (activeLangFilter) {
        filtered = filtered.filter((f) => {
            const lang = f.is_binary ? 'Binary' : f.language || detectLanguageClientSide(f.rel_path || f.filename || '');
            return lang === activeLangFilter;
        });
    }

    if (activeExtFilter) {
        filtered = filtered.filter((f) => {
            const name = (f.rel_path || f.name || f.filename || '').toLowerCase();
            if (activeExtFilter === 'no ext') return !name.includes('.');
            return name.endsWith(activeExtFilter);
        });
    }

    if (batchSearchQuery) {
        filtered = filtered.filter((f) => {
            const name = (f.rel_path || f.name || f.filename || '').toLowerCase();
            const lang = (f.language || '').toLowerCase();
            return name.includes(batchSearchQuery) || lang.includes(batchSearchQuery);
        });
    }

    if (currentSortColumn) {
        const factor = currentSortAsc ? 1 : -1;
        filtered.sort((a, b) => {
            if (currentSortColumn === 'name') {
                const valA = a.rel_path || a.name || a.filename || '';
                const valB = b.rel_path || b.name || b.filename || '';
                return factor * batchCollator.compare(valA, valB);
            }
            if (currentSortColumn === 'language') {
                const valA = a.language || '';
                const valB = b.language || '';
                return factor * batchCollator.compare(valA, valB);
            }
            let valA = 0;
            let valB = 0;
            if (currentSortColumn === 'total') {
                valA = a.total_lines || 0;
                valB = b.total_lines || 0;
            } else if (currentSortColumn === 'empty') {
                valA = a.empty_lines || 0;
                valB = b.empty_lines || 0;
            } else if (currentSortColumn === 'content') {
                valA = a.content_lines || 0;
                valB = b.content_lines || 0;
            } else if (currentSortColumn === 'size') {
                valA = a.file_size_bytes || 0;
                valB = b.file_size_bytes || 0;
            }
            return factor * (valA - valB);
        });
    }

    return filtered;
}

async function inspectBatchRowPath(filePath) {
    if (!filePath) return;
    if (!(await confirmDiscardDirty())) return;
    document.getElementById('filepath-input').value = filePath;
    countFromPath(filePath);
    const backBanner = document.getElementById('back-to-batch-banner');
    if (backBanner) {
        setHidden(backBanner, false);
        const countSpan = document.getElementById('batch-return-count');
        if (countSpan) countSpan.innerText = batchResults.length.toLocaleString();
    }
    switchTab('file');
}

function renderFilteredBatchTable() {
    const tbody = document.getElementById('batch-tbody');
    if (!tbody) return [];

    if (!batchResults || batchResults.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="batch-empty-cell">
                    <div id="batch-empty-dropzone" class="embedded-dropzone embedded-dropzone--compact">
                        <div class="drop-icon-circle">
                            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke-width="2"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>
                        </div>
                        <h2 class="drop-title">Drag & Drop a Folder or Project</h2>
                        <p class="drop-subtitle">
                            Recursively scans all files and subdirectories with multi-threaded Rust speed.
                        </p>
                        <div class="drop-actions">
                            <button type="button" class="btn btn-secondary" data-batch-action="choose-folder">Choose Folder</button>
                            <button type="button" class="btn btn-primary" data-batch-action="choose-files">Choose Files</button>
                        </div>
                    </div>
                </td>
            </tr>
        `;
        document.getElementById('batch-summary-lbl').innerText = 'Scanned 0 files';
        return [];
    }

    const filtered = getFilteredSortedBatchFiles();

    if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="batch-status-cell">No files match current filter</td></tr>';
        document.getElementById('batch-summary-lbl').innerText = `Showing 0 files (Filtered from ${batchResults.length})`;
        return filtered;
    }

    let totalLines = 0;
    let totalEmpty = 0;
    let totalContent = 0;
    let totalCode = 0;
    let totalComments = 0;
    let totalBytes = 0;
    for (let i = 0; i < filtered.length; i++) {
        totalLines += filtered[i].total_lines || 0;
        totalEmpty += filtered[i].empty_lines || 0;
        totalContent += filtered[i].content_lines || 0;
        totalCode += filtered[i].code_lines ?? filtered[i].content_lines ?? 0;
        totalComments += filtered[i].comment_lines ?? 0;
        totalBytes += filtered[i].file_size_bytes || 0;
    }

    const toRender = filtered.slice(0, batchDisplayLimit);
    const rows = [];
    for (let i = 0; i < toRender.length; i++) {
        const item = toRender[i];
        const binBadge = item.is_binary ? '<span class="bin-badge">BIN</span>' : '';
        const p = escapeHtml(item.abs_path || item.path || '');
        const disp = escapeHtml(item.rel_path || item.name || item.filename || '');
        const lang = escapeHtml(item.is_binary ? 'Binary' : item.language || detectLanguageClientSide(disp));
        const codeText = item.is_binary
            ? '0'
            : `${Number(item.code_lines ?? item.content_lines ?? 0).toLocaleString()} / ${Number(item.comment_lines ?? 0).toLocaleString()}c`;
        rows.push(`
            <tr data-path="${p}" title="Click to inspect this file in Single File view">
                <td class="td-mono">
                    <button type="button" class="row-inspect-btn">
                        <span>${disp}${binBadge}</span>
                        <span class="row-inspect-arrow" aria-hidden="true">↗</span>
                    </button>
                </td>
                <td class="td-lang">${lang}</td>
                <td class="td-num-total">${Number(item.total_lines || 0).toLocaleString()}</td>
                <td class="td-num-empty">${Number(item.empty_lines || 0).toLocaleString()}</td>
                <td class="td-num-content" title="Code lines / Comment lines">${codeText}</td>
                <td class="td-num-size">${escapeHtml(item.file_size_formatted || '')}</td>
            </tr>
        `);
    }

    if (filtered.length > batchDisplayLimit) {
        rows.push(`
            <tr>
                <td colspan="6" class="batch-load-more-cell">
                    <span class="batch-load-more-label">Showing ${batchDisplayLimit} of ${filtered.length.toLocaleString()} files</span>
                    <button type="button" class="btn btn-secondary btn-sm" data-batch-load="500">Load Next 500</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-batch-load="all">Load All (${filtered.length.toLocaleString()})</button>
                </td>
            </tr>
        `);
    }

    tbody.innerHTML = rows.join('');

    const filterTxt = filtered.length !== batchResults.length ? ` (Filtered from ${batchResults.length})` : '';
    document.getElementById('batch-summary-lbl').innerText =
        `Showing ${toRender.length} of ${filtered.length} files${filterTxt} • Lines: ${totalLines.toLocaleString()} • Code: ${totalCode.toLocaleString()} • Comments: ${totalComments.toLocaleString()} • Empty: ${totalEmpty.toLocaleString()} • ${formatBytesClientSide(totalBytes)}`;
    return filtered;
}

function loadMoreBatchFiles(count) {
    batchDisplayLimit += count;
    renderFilteredBatchTable();
}

function loadAllBatchFiles() {
    batchDisplayLimit = 1000000;
    renderFilteredBatchTable();
}

function renderBatchResults(data) {
    currentBatchSummary = Array.isArray(data) ? null : data;
    batchResults = Array.isArray(data) ? data : data && data.files ? data.files : [];
    batchDisplayLimit = 300;
    currentSortColumn = null;
    currentSortAsc = true;
    activeExtFilter = null;
    activeLangFilter = null;
    batchSearchQuery = '';
    const fIn = document.getElementById('batch-filter-input');
    if (fIn) fIn.value = '';

    buildExtPills(batchResults);
    renderLanguageBreakdown(batchResults, currentBatchSummary);
    updateSortIcons();
    renderFilteredBatchTable();

    const hasRows = batchResults.length > 0;
    setHidden(document.getElementById('btn-export-batch'), !hasRows);
    setHidden(document.getElementById('btn-export-batch-md'), !hasRows);
    setHidden(document.getElementById('btn-export-batch-json'), !hasRows);
}

function escapeMarkdownCell(s) {
    return String(s || '').replace(/\|/g, '\\|').replace(/`/g, '\\`');
}

function escapeCsvCell(s) {
    return '"' + String(s ?? '').replace(/"/g, '""') + '"';
}

function exportTextViaDialog(defaultName, filterName, extensions, content, onSuccess) {
    if (window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke) {
        apiCall('save-text-file-dialog', {
            defaultName,
            filterName,
            extensions,
            content,
        })
            .then((savedPath) => {
                if (savedPath) {
                    if (onSuccess) onSuccess(savedPath);
                    else showToast(`Saved to ${getPathBasename(savedPath)}`);
                }
            })
            .catch((err) => showToast('Export failed: ' + err));
    } else {
        const mime = extensions[0] === 'json' ? 'application/json' : 'text/csv;charset=utf-8;';
        const blob = new Blob([content], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = defaultName;
        a.click();
        URL.revokeObjectURL(url);
        if (onSuccess) onSuccess(defaultName);
    }
}

function exportBatchMarkdown() {
    const rowsToExport = getFilteredSortedBatchFiles();
    if (!rowsToExport.length) return;
    let totalLines = 0;
    let totalEmpty = 0;
    let totalCode = 0;
    let totalComments = 0;
    let totalBytes = 0;
    let md = '### 📊 LineCounter Batch Scan Report\n\n';
    md += '| File / Relative Path | Language | Total | Empty | Code | Comments | Size |\n';
    md += '| :--- | :--- | :---: | :---: | :---: | :---: | :---: |\n';

    rowsToExport.forEach((r) => {
        const name = escapeMarkdownCell(r.rel_path || r.name || r.filename || '');
        const lang = escapeMarkdownCell(r.is_binary ? 'Binary' : r.language || detectLanguageClientSide(name));
        const code = r.code_lines ?? r.content_lines ?? 0;
        const comments = r.comment_lines ?? 0;
        totalLines += r.total_lines || 0;
        totalEmpty += r.empty_lines || 0;
        totalCode += code;
        totalComments += comments;
        totalBytes += r.file_size_bytes || 0;
        md += `| \`${name}\` | ${lang} | ${Number(r.total_lines || 0).toLocaleString()} | ${Number(r.empty_lines || 0).toLocaleString()} | ${Number(code).toLocaleString()} | ${Number(comments).toLocaleString()} | ${r.file_size_formatted || ''} |\n`;
    });
    md += `| **Total (${rowsToExport.length} files)** | | **${totalLines.toLocaleString()}** | **${totalEmpty.toLocaleString()}** | **${totalCode.toLocaleString()}** | **${totalComments.toLocaleString()}** | **${formatBytesClientSide(totalBytes)}** |\n`;

    navigator.clipboard
        .writeText(md)
        .then(() => showToast('Markdown Table Copied to Clipboard!'))
        .catch(() => showToast('Could not copy to clipboard'));
}

function exportBatchCsv() {
    const rowsToExport = getFilteredSortedBatchFiles();
    if (!rowsToExport.length) return;
    let totalLines = 0;
    let totalEmpty = 0;
    let totalContent = 0;
    let totalCode = 0;
    let totalComments = 0;
    let totalBytes = 0;
    let csv = 'File / Relative Path,Language,Total Lines,Empty Lines,Content Lines,Code Lines,Comment Lines,Size\n';
    rowsToExport.forEach((r) => {
        const name = r.rel_path || r.name || r.filename || '';
        const lang = r.is_binary ? 'Binary' : r.language || detectLanguageClientSide(name);
        const code = r.code_lines ?? r.content_lines ?? 0;
        const comments = r.comment_lines ?? 0;
        totalLines += r.total_lines || 0;
        totalEmpty += r.empty_lines || 0;
        totalContent += r.content_lines || 0;
        totalCode += code;
        totalComments += comments;
        totalBytes += r.file_size_bytes || 0;
        csv += `${escapeCsvCell(name)},${escapeCsvCell(lang)},${r.total_lines || 0},${r.empty_lines || 0},${r.content_lines || 0},${code},${comments},${escapeCsvCell(r.file_size_formatted || '')}\n`;
    });
    csv += `${escapeCsvCell(`Total (${rowsToExport.length} files)`)},,${totalLines},${totalEmpty},${totalContent},${totalCode},${totalComments},${escapeCsvCell(formatBytesClientSide(totalBytes))}\n`;

    exportTextViaDialog(`linecounter_batch_${Date.now()}.csv`, 'CSV Report', ['csv'], csv, () => {
        showToast('CSV Report Saved!');
    });
}

function exportBatchJson() {
    const rowsToExport = getFilteredSortedBatchFiles();
    if (!rowsToExport.length) return;
    const payload = {
        target_directory: currentBatchDir || null,
        exported_at: new Date().toISOString(),
        total_files: rowsToExport.length,
        total_lines: rowsToExport.reduce((a, r) => a + (r.total_lines || 0), 0),
        total_empty_lines: rowsToExport.reduce((a, r) => a + (r.empty_lines || 0), 0),
        total_content_lines: rowsToExport.reduce((a, r) => a + (r.content_lines || 0), 0),
        total_code_lines: rowsToExport.reduce((a, r) => a + (r.code_lines ?? r.content_lines ?? 0), 0),
        total_comment_lines: rowsToExport.reduce((a, r) => a + (r.comment_lines ?? 0), 0),
        total_size_bytes: rowsToExport.reduce((a, r) => a + (r.file_size_bytes || 0), 0),
        language_breakdown: computeLanguageBreakdownClientSide(rowsToExport),
        files: rowsToExport.map((r) => ({
            rel_path: r.rel_path || r.name || r.filename || '',
            abs_path: r.abs_path || r.path || '',
            language: r.is_binary ? 'Binary' : r.language || detectLanguageClientSide(r.rel_path || r.filename || ''),
            total_lines: r.total_lines || 0,
            empty_lines: r.empty_lines || 0,
            content_lines: r.content_lines || 0,
            code_lines: r.code_lines ?? r.content_lines ?? 0,
            comment_lines: r.comment_lines ?? 0,
            file_size_bytes: r.file_size_bytes || 0,
            is_binary: Boolean(r.is_binary),
        })),
    };
    const json = JSON.stringify(payload, null, 2);
    exportTextViaDialog(`linecounter_batch_${Date.now()}.json`, 'JSON Report', ['json'], json, () => {
        showToast('JSON Report Saved!');
    });
}

