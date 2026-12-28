'use strict';

function applyCodeZoom(px, skipSave = false) {
    const clamped = Math.min(22, Math.max(11, Math.round(px * 10) / 10));
    codeFontSizePx = clamped;
    document.documentElement.style.setProperty('--code-font-size', `${clamped}px`);
    syncZoomReadout();
    if (!skipSave) saveUserPreferences();
}

function syncZoomReadout() {
    const el = document.getElementById('setting-zoom-readout');
    if (el) {
        const pct = Math.round((codeFontSizePx / 13.6) * 100);
        el.textContent = `${codeFontSizePx}px (${pct}%)`;
    }
    const slider = document.getElementById('setting-zoom-slider');
    if (slider) {
        slider.value = String(codeFontSizePx);
    }
}

function syncStorageSummary() {
    const files = getRecentList(STORAGE_KEYS.recentFiles);
    const folders = getRecentList(STORAGE_KEYS.recentFolders);
    const summaryEl = document.getElementById('setting-history-summary');
    if (summaryEl) {
        summaryEl.textContent = `${files.length} recent file${files.length === 1 ? '' : 's'} • ${folders.length} recent folder${folders.length === 1 ? '' : 's'}`;
    }
    const clearBtn = document.getElementById('setting-clear-recents');
    if (clearBtn) {
        clearBtn.disabled = files.length + folders.length === 0;
    }
}

function adjustCodeZoom(delta) {
    applyCodeZoom(codeFontSizePx + delta);
    const pct = Math.round((codeFontSizePx / 13.6) * 100);
    showToast(`Code zoom: ${pct}% (${codeFontSizePx}px)`);
}

function resetCodeZoom() {
    applyCodeZoom(13.6);
    showToast('Code zoom reset (100%)');
}


function sanitizeIgnoredFolders(list) {
    if (!Array.isArray(list)) return DEFAULT_IGNORED_FOLDERS.slice();
    const seen = new Set();
    const out = [];
    for (const raw of list) {
        const cleaned = String(raw ?? '').trim().replace(/^[/\\]+|[/\\]+$/g, '');
        if (!cleaned || seen.has(cleaned)) continue;
        seen.add(cleaned);
        out.push(cleaned);
    }
    return out;
}

function cycleTheme() {
    const idx = THEME_ORDER.indexOf(currentTheme);
    const next = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
    applyTheme(next);
}

function normalizeThemeId(themeId) {
    if (themeId === 'daylight') return 'light';
    if (themeId === 'midnight') return 'dark';
    return THEMES[themeId] ? themeId : 'obsidian';
}

function applyTheme(themeId, skipSave = false) {
    const validId = normalizeThemeId(themeId);
    const meta = THEMES[validId];
    currentTheme = validId;
    document.documentElement.setAttribute('data-theme', validId);
    document.documentElement.style.colorScheme = meta.scheme;

    const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
    if (colorSchemeMeta) colorSchemeMeta.setAttribute('content', meta.scheme);

    const pickerBtn = document.getElementById('btn-theme-picker');
    if (pickerBtn) {
        pickerBtn.title = `Theme: ${meta.label}`;
        pickerBtn.setAttribute('aria-label', `Theme: ${meta.label}. Click to switch theme.`);
    }

    if (!skipSave) saveUserPreferences();
    if (typeof syncSettingsModalFromState === 'function') syncSettingsModalFromState();
}

prefersDarkMedia.addEventListener('change', () => {
    if (currentTheme === 'system') {
        const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
        if (colorSchemeMeta) colorSchemeMeta.setAttribute('content', 'light dark');
    }
});

function loadUserPreferences() {
    try {
        const raw = localStorage.getItem(STORAGE_KEYS.prefs);
        if (!raw) {
            applyTheme('obsidian', true);
            return;
        }
        const prefs = JSON.parse(raw);
        applyTheme(typeof prefs.theme === 'string' ? prefs.theme : 'obsidian', true);
        if (typeof prefs.ws === 'boolean') document.getElementById('opt-ws').checked = prefs.ws;
        if (typeof prefs.editor === 'boolean') document.getElementById('opt-editor').checked = prefs.editor;
        if (typeof prefs.recursive === 'boolean') document.getElementById('opt-recursive').checked = prefs.recursive;
        if (typeof prefs.wrap === 'boolean' && prefs.wrap !== isWrapped) toggleLineWrap(true);
        if (typeof prefs.zoom === 'number' && !Number.isNaN(prefs.zoom)) applyCodeZoom(prefs.zoom, true);
        if (typeof prefs.hideBinaries === 'boolean') {
            const cb = document.getElementById('batch-hide-bin');
            if (cb) cb.checked = prefs.hideBinaries;
        }
        if (typeof prefs.customIgnores === 'string') {
            const inp = document.getElementById('batch-ignore-input');
            if (inp) inp.value = prefs.customIgnores;
        }
        if (Array.isArray(prefs.ignoredFolders)) {
            ignoredFolders = sanitizeIgnoredFolders(prefs.ignoredFolders);
        } else {
            ignoredFolders = DEFAULT_IGNORED_FOLDERS.slice();
        }
    } catch (_) {}
}

function saveUserPreferences() {
    try {
        localStorage.setItem(
            STORAGE_KEYS.prefs,
            JSON.stringify({
                ws: Boolean(document.getElementById('opt-ws')?.checked),
                editor: Boolean(document.getElementById('opt-editor')?.checked),
                recursive: Boolean(document.getElementById('opt-recursive')?.checked),
                wrap: isWrapped,
                zoom: codeFontSizePx,
                hideBinaries: Boolean(document.getElementById('batch-hide-bin')?.checked),
                customIgnores: document.getElementById('batch-ignore-input')?.value || '',
                ignoredFolders: ignoredFolders.slice(),
                theme: currentTheme,
            })
        );
    } catch (_) {}
}

function getRecentList(key) {
    try {
        const raw = localStorage.getItem(key);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
        return [];
    }
}

function addRecentEntry(key, pathValue) {
    if (!pathValue) return;
    try {
        const existing = getRecentList(key).filter((item) => item !== pathValue);
        existing.unshift(pathValue);
        localStorage.setItem(key, JSON.stringify(existing.slice(0, 6)));
        renderRecentStrips();
    } catch (_) {}
}

function clearRecentEntries(key) {
    try {
        localStorage.removeItem(key);
    } catch (_) {}
    renderRecentStrips();
}


function renderRecentStrips() {
    const filesStrip = document.getElementById('recent-files-strip');
    const foldersStrip = document.getElementById('recent-folders-strip');

    if (filesStrip) {
        const files = getRecentList(STORAGE_KEYS.recentFiles);
        if (!files.length) {
            filesStrip.classList.remove('is-visible');
            filesStrip.innerHTML = '';
        } else {
            filesStrip.classList.add('is-visible');
            filesStrip.innerHTML =
                '<span class="recent-label">Recent:</span>' +
                files
                    .map(
                        (p, idx) =>
                            `<button type="button" class="recent-chip" data-recent-file-idx="${idx}" title="${escapeHtml(p)}">${escapeHtml(getPathBasename(p))}</button>`
                    )
                    .join('') +
                '<button type="button" class="recent-clear-btn" data-clear-recent="files" title="Clear recent files">Clear</button>';
        }
    }

    if (foldersStrip) {
        const folders = getRecentList(STORAGE_KEYS.recentFolders);
        if (!folders.length) {
            foldersStrip.classList.remove('is-visible');
            foldersStrip.innerHTML = '';
        } else {
            foldersStrip.classList.add('is-visible');
            foldersStrip.innerHTML =
                '<span class="recent-label">Recent:</span>' +
                folders
                    .map(
                        (p, idx) =>
                            `<button type="button" class="recent-chip" data-recent-dir-idx="${idx}" title="${escapeHtml(p)}">${escapeHtml(getPathBasename(p))}</button>`
                    )
                    .join('') +
                '<button type="button" class="recent-clear-btn" data-clear-recent="folders" title="Clear recent folders">Clear</button>';
        }
    }

    syncStorageSummary();
}


function syncSettingsModalFromState() {
    const syncCheck = (srcId, dstId) => {
        const src = document.getElementById(srcId);
        const dst = document.getElementById(dstId);
        if (src && dst) dst.checked = src.checked;
    };
    syncCheck('opt-ws', 'setting-opt-ws');
    syncCheck('opt-editor', 'setting-opt-editor');
    syncCheck('opt-recursive', 'setting-opt-recursive');
    syncCheck('batch-hide-bin', 'setting-hide-bin');

    const wrapEl = document.getElementById('setting-wrap-lines');
    if (wrapEl) wrapEl.checked = isWrapped;

    const ignoreSrc = document.getElementById('batch-ignore-input');
    const ignoreDst = document.getElementById('setting-custom-ignores');
    if (ignoreSrc && ignoreDst && document.activeElement !== ignoreDst) {
        ignoreDst.value = ignoreSrc.value;
    }

    if (typeof renderIgnoredFoldersEditor === 'function') {
        renderIgnoredFoldersEditor();
    }

    syncZoomReadout();
    syncStorageSummary();
}

function resetAllPreferences() {
    const ws = document.getElementById('opt-ws');
    const ed = document.getElementById('opt-editor');
    const rec = document.getElementById('opt-recursive');
    const hideBin = document.getElementById('batch-hide-bin');
    const ignores = document.getElementById('batch-ignore-input');

    if (ws) ws.checked = true;
    if (ed) ed.checked = false;
    if (rec) rec.checked = true;
    if (hideBin) hideBin.checked = false;
    if (ignores) ignores.value = '';
    if (isWrapped) toggleLineWrap(true);
    ignoredFolders = DEFAULT_IGNORED_FOLDERS.slice();

    applyCodeZoom(13.6, true);
    applyTheme('obsidian', true);
    saveUserPreferences();
    syncSettingsModalFromState();
    recalculateCurrent();
    if (currentBatchDir) scanPathFolder(currentBatchDir, true);
    else if (batchResults.length > 0) renderFilteredBatchTable();
    showToast('All settings reset to defaults');
}
