'use strict';

function bindEvents() {
    // Tabs
    document.querySelectorAll('.tab-nav [data-tab]').forEach((btn) => {
        btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Header modal triggers
    document.getElementById('btn-theme-picker')?.addEventListener('click', cycleTheme);
    document.getElementById('btn-open-connect')?.addEventListener('click', toggleConnectModal);
    document.getElementById('btn-open-help')?.addEventListener('click', () => toggleHelpModal('settings'));

    // Settings strip switches
    document.getElementById('opt-ws')?.addEventListener('change', recalculateCurrent);
    document.getElementById('opt-editor')?.addEventListener('change', recalculateCurrent);
    document.getElementById('opt-recursive')?.addEventListener('change', recalculateBatchOnRecursiveChange);

    // Single File tab controls
    document.getElementById('btn-back-to-batch')?.addEventListener('click', returnToBatchScanner);
    document.getElementById('filepath-input')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') countFromPathInput();
    });
    document.getElementById('file-input-hidden')?.addEventListener('change', (e) => {
        handleFilePicked(e.target.files[0]);
    });
    document.getElementById('btn-browse-files')?.addEventListener('click', openBatchFilesNative);

    // Recent strips (delegated)
    document.getElementById('recent-files-strip')?.addEventListener('click', async (e) => {
        const clearBtn = e.target.closest('[data-clear-recent="files"]');
        if (clearBtn) {
            clearRecentEntries(STORAGE_KEYS.recentFiles);
            return;
        }
        const chip = e.target.closest('[data-recent-file-idx]');
        if (chip) {
            const files = getRecentList(STORAGE_KEYS.recentFiles);
            const target = files[Number(chip.dataset.recentFileIdx)];
            if (target && (await confirmDiscardDirty())) {
                document.getElementById('filepath-input').value = target;
                countFromPath(target);
            }
        }
    });

    document.getElementById('recent-folders-strip')?.addEventListener('click', (e) => {
        const clearBtn = e.target.closest('[data-clear-recent="folders"]');
        if (clearBtn) {
            clearRecentEntries(STORAGE_KEYS.recentFolders);
            return;
        }
        const chip = e.target.closest('[data-recent-dir-idx]');
        if (chip) {
            const folders = getRecentList(STORAGE_KEYS.recentFolders);
            const target = folders[Number(chip.dataset.recentDirIdx)];
            if (target) {
                document.getElementById('dirpath-input').value = target;
                scanPathFolder(target);
            }
        }
    });

    // Metric cards interactive jumps
    document.getElementById('card-empty-lines')?.addEventListener('click', () => jumpToEmptyLine(1));
    document.getElementById('m-max-len')?.addEventListener('click', jumpToLongestLine);

    // Viewer header filters and toolbar
    document.querySelectorAll('.filter-pills [data-line-filter]').forEach((btn) => {
        btn.addEventListener('click', () => setLineFilter(btn.dataset.lineFilter, btn));
    });
    document.getElementById('viewer-search')?.addEventListener('input', onSearchInput);
    document.getElementById('goto-line-input')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') executeGoToLine();
    });
    document.getElementById('btn-goto-line')?.addEventListener('click', executeGoToLine);
    document.getElementById('btn-open-find')?.addEventListener('click', () => openFindWidget(false));
    document.getElementById('btn-visual-preview')?.addEventListener('click', toggleVisualPreview);
    document.getElementById('btn-toggle-editor')?.addEventListener('click', toggleEditorMode);
    document.getElementById('btn-save-file')?.addEventListener('click', saveCurrentFile);
    document.getElementById('btn-revert-file')?.addEventListener('click', revertCurrentFile);
    document.getElementById('btn-prev-empty')?.addEventListener('click', () => jumpToEmptyLine(-1));
    document.getElementById('btn-next-empty')?.addEventListener('click', () => jumpToEmptyLine(1));
    document.getElementById('btn-wrap-lines')?.addEventListener('click', () => toggleLineWrap());
    document.getElementById('btn-reload-file')?.addEventListener('click', reloadCurrentFile);
    document.getElementById('btn-watch-file')?.addEventListener('click', toggleFileWatch);
    document.getElementById('btn-zoom-out')?.addEventListener('click', () => adjustCodeZoom(-1));
    document.getElementById('btn-zoom-in')?.addEventListener('click', () => adjustCodeZoom(1));
    document.getElementById('btn-copy-cleaned')?.addEventListener('click', copyCleanedContent);
    document.getElementById('btn-copy-summary')?.addEventListener('click', copyStatsSummary);
    document.getElementById('btn-copy-markdown')?.addEventListener('click', copyStatsMarkdown);

    // Find & Replace widget
    document.getElementById('find-widget-input')?.addEventListener('input', onFindWidgetInput);
    document.getElementById('find-widget-input')?.addEventListener('keydown', handleFindKeydown);
    document.getElementById('find-widget-case')?.addEventListener('click', toggleFindCase);
    document.getElementById('find-widget-regex')?.addEventListener('click', toggleFindRegex);
    document.getElementById('find-widget-prev')?.addEventListener('click', () => findNavigate(-1));
    document.getElementById('find-widget-next')?.addEventListener('click', () => findNavigate(1));
    document.getElementById('find-widget-toggle-replace')?.addEventListener('click', toggleReplaceRow);
    document.getElementById('find-widget-close')?.addEventListener('click', closeFindWidget);
    document.getElementById('replace-widget-input')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') executeReplaceOne();
    });
    document.getElementById('btn-replace-all')?.addEventListener('click', executeReplaceAll);
    document.getElementById('btn-replace-one')?.addEventListener('click', executeReplaceOne);

    // Code preview container delegation (dropzone browse, load more, click line # to copy file:line)
    document.getElementById('preview-lines')?.addEventListener('click', (e) => {
        const browseBtn = e.target.closest('#btn-empty-browse-files');
        if (browseBtn) {
            e.stopPropagation();
            openBatchFilesNative();
            return;
        }
        if (e.target.closest('#file-empty-dropzone')) {
            openBatchFilesNative();
            return;
        }
        const loadMoreBtn = e.target.closest('[data-load-more-lines]');
        if (loadMoreBtn) {
            appendNextLinesChunk(Number(loadMoreBtn.dataset.loadMoreLines) || 500);
            return;
        }
        const copyStringBtn = e.target.closest('[data-copy-string]');
        if (copyStringBtn) {
            const val = copyStringBtn.dataset.copyString || '';
            navigator.clipboard
                .writeText(val)
                .then(() => showToast('Copied string to clipboard'))
                .catch(() => {});
            return;
        }
        const extLink = e.target.closest('[data-external-url]');
        if (extLink) {
            e.preventDefault();
            openExternalUrl(extLink.dataset.externalUrl);
            return;
        }
        const lineNumEl = e.target.closest('.line-num');
        if (lineNumEl) {
            const row = lineNumEl.closest('.code-line');
            const lineNum = row?.dataset.line;
            if (lineNum) {
                const name = currentStats?.rel_path || currentStats?.filename || 'file';
                const ref = `${name}:${lineNum}`;
                navigator.clipboard
                    .writeText(ref)
                    .then(() => showToast(`Copied ${ref}`))
                    .catch(() => {});
            }
        }
    });

    // Editor textarea
    document.getElementById('editor-textarea')?.addEventListener('input', onEditorInput);
    document.getElementById('editor-textarea')?.addEventListener('scroll', syncEditorScroll);

    // Live Paste tab
    document.getElementById('btn-live-paste')?.addEventListener('click', pasteFromClipboard);
    document.getElementById('btn-live-copy-cleaned')?.addEventListener('click', copyLiveCleaned);
    document.getElementById('btn-live-copy-summary')?.addEventListener('click', copyLiveSummary);
    document.getElementById('btn-live-clear')?.addEventListener('click', clearLiveEditor);
    document.getElementById('live-textarea')?.addEventListener('input', updateLiveStats);

    // Batch tab controls
    document.getElementById('batch-files-input')?.addEventListener('change', (e) => {
        handleBatchFilesPicked(e.target.files);
    });
    document.getElementById('batch-dir-input')?.addEventListener('change', (e) => {
        handleBatchDirectoryPicked(e.target.files);
    });
    document.getElementById('btn-batch-choose-files')?.addEventListener('click', openBatchFilesNative);
    document.getElementById('btn-batch-choose-folder')?.addEventListener('click', openFolderNative);
    document.getElementById('dirpath-input')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') scanPathFolder();
    });
    document.getElementById('btn-scan-path')?.addEventListener('click', () => scanPathFolder());
    document.getElementById('btn-refresh-batch')?.addEventListener('click', refreshCurrentBatch);
    document.getElementById('batch-filter-input')?.addEventListener('input', onBatchFilterChange);

    document.getElementById('batch-hide-bin')?.addEventListener('change', () => {
        saveUserPreferences();
        if (currentBatchDir) scanPathFolder(currentBatchDir, true);
        else renderFilteredBatchTable();
    });

    const ignoreInput = document.getElementById('batch-ignore-input');
    if (ignoreInput) {
        ignoreInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                saveUserPreferences();
                if (currentBatchDir) scanPathFolder(currentBatchDir, true);
            }
        });
        ignoreInput.addEventListener('blur', () => {
            saveUserPreferences();
        });
    }

    document.getElementById('batch-ext-pills')?.addEventListener('click', (e) => {
        const pill = e.target.closest('.ext-pill[data-ext]');
        if (!pill) return;
        setExtFilter(pill.dataset.ext === 'all' ? null : pill.dataset.ext);
    });

    document.getElementById('batch-lang-bar')?.addEventListener('click', (e) => {
        const seg = e.target.closest('.lang-bar-seg[data-lang]');
        if (seg) setLangFilter(seg.dataset.lang);
    });

    document.getElementById('batch-lang-chips')?.addEventListener('click', (e) => {
        const chip = e.target.closest('.lang-chip[data-lang]');
        if (!chip) return;
        setLangFilter(chip.dataset.lang === 'all' ? null : chip.dataset.lang);
    });

    document.getElementById('batch-tbody')?.addEventListener('click', (e) => {
        const actionBtn = e.target.closest('[data-batch-action]');
        if (actionBtn) {
            e.stopPropagation();
            if (actionBtn.dataset.batchAction === 'choose-folder') openFolderNative();
            else if (actionBtn.dataset.batchAction === 'choose-files') openBatchFilesNative();
            return;
        }
        if (e.target.closest('#batch-empty-dropzone')) {
            openFolderNative();
            return;
        }
        const loadBtn = e.target.closest('[data-batch-load]');
        if (loadBtn) {
            e.stopPropagation();
            if (loadBtn.dataset.batchLoad === 'all') loadAllBatchFiles();
            else loadMoreBatchFiles(Number(loadBtn.dataset.batchLoad) || 500);
            return;
        }
        const tr = e.target.closest('tr[data-path]');
        if (tr && tr.dataset.path) {
            inspectBatchRowPath(tr.dataset.path);
        }
    });

    document.getElementById('btn-export-batch-md')?.addEventListener('click', exportBatchMarkdown);
    document.getElementById('btn-export-batch')?.addEventListener('click', exportBatchCsv);
    document.getElementById('btn-export-batch-json')?.addEventListener('click', exportBatchJson);

    // Connect modal external URLs (delegated)
    document.getElementById('connect-modal')?.addEventListener('click', (e) => {
        const target = e.target.closest('[data-external-url]');
        if (target && target.dataset.externalUrl) {
            openExternalUrl(target.dataset.externalUrl);
        }
    });

    // Interactive hover gradient cards
    document.querySelectorAll('.interactive-hover-card').forEach((card) => {
        card.addEventListener('mousemove', (e) => {
            const rect = card.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            card.style.setProperty('--mouse-x', x + 'px');
            card.style.setProperty('--mouse-y', y + 'px');
            const centerX = rect.width / 2;
            const centerY = rect.height / 2;
            const rad = Math.atan2(y - centerY, x - centerX);
            const deg = (rad * (180 / Math.PI) + 90 + 360) % 360;
            card.style.setProperty('--card-angle', deg + 'deg');
        });
    });

    // Drag & Drop window events
    ['dragenter', 'dragover'].forEach((eventName) => {
        window.addEventListener(
            eventName,
            (e) => {
                e.preventDefault();
                const overlay = document.getElementById('window-drag-overlay');
                if (eventName === 'dragenter') {
                    windowDragDepth++;
                    if (overlay) overlay.classList.add('active');
                }
                if (e.dataTransfer) {
                    e.dataTransfer.dropEffect = 'copy';
                }
            },
            false
        );
    });

    ['dragleave', 'dragend'].forEach((eventName) => {
        window.addEventListener(
            eventName,
            (e) => {
                e.preventDefault();
                windowDragDepth--;
                if (windowDragDepth <= 0 || eventName === 'dragend') {
                    clearDragOverlay();
                }
            },
            false
        );
    });

    window.addEventListener('blur', clearDragOverlay);
    window.addEventListener('drop', (e) => {
        e.preventDefault();
        clearDragOverlay();
        handleAnyDropEvent(e);
    });

    // Global Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
        const mod = e.ctrlKey || e.metaKey;
        const activeTab = getActiveTabId();

        if (e.key === 'Escape') {
            clearDragOverlay();
            const findCard = document.getElementById('find-replace-card');
            if (findCard && !findCard.classList.contains('is-hidden')) {
                closeFindWidget();
                return;
            }
            const h = document.getElementById('help-modal');
            const c = document.getElementById('connect-modal');
            const cm = document.getElementById('confirm-modal');
            const modalOpen = (h && h.open) || (c && c.open) || (cm && cm.open);
            if (!modalOpen) {
                const backBanner = document.getElementById('back-to-batch-banner');
                if (backBanner && !backBanner.classList.contains('is-hidden')) {
                    returnToBatchScanner();
                }
            }
        } else if (mod && e.key === '1') {
            e.preventDefault();
            switchTab('file');
        } else if (mod && e.key === '2') {
            e.preventDefault();
            switchTab('batch');
        } else if (mod && e.key === '3') {
            e.preventDefault();
            switchTab('paste');
        } else if (mod && e.key === 'o' && !e.shiftKey) {
            e.preventDefault();
            openFileNative();
        } else if (mod && e.shiftKey && (e.key === 'O' || e.key === 'o')) {
            e.preventDefault();
            openFolderNative();
        } else if (mod && (e.key === 'w' || e.key === 'W')) {
            e.preventDefault();
            toggleLineWrap();
        } else if (e.key === 'F1') {
            e.preventDefault();
            toggleHelpModal('guide');
        } else if (mod && e.key === ',') {
            e.preventDefault();
            toggleHelpModal('settings');
        } else if (mod && (e.key === 'f' || e.key === 'F')) {
            e.preventDefault();
            const helpModal = document.getElementById('help-modal');
            if (helpModal && helpModal.open) {
                const searchInp = document.getElementById('guide-search-input');
                if (searchInp) {
                    searchInp.focus();
                    searchInp.select();
                }
                return;
            }
            if (activeTab === 'batch') {
                const inp = document.getElementById('batch-filter-input');
                if (inp) {
                    inp.focus();
                    inp.select();
                }
            } else if (activeTab === 'paste') {
                document.getElementById('live-textarea')?.focus();
            } else {
                openFindWidget(false);
            }
        } else if (mod && (e.key === 'h' || e.key === 'H')) {
            e.preventDefault();
            if (activeTab === 'file') openFindWidget(true);
        } else if (mod && (e.key === 'e' || e.key === 'E')) {
            e.preventDefault();
            toggleEditorMode();
        } else if (mod && (e.key === 's' || e.key === 'S')) {
            e.preventDefault();
            if (isEditorMode || isFileDirty) saveCurrentFile();
        } else if (mod && (e.key === 'r' || e.key === 'R')) {
            e.preventDefault();
            if (activeTab === 'batch') refreshCurrentBatch();
            else reloadCurrentFile();
        } else if (mod && (e.key === 'g' || e.key === 'G')) {
            e.preventDefault();
            focusGoToInput();
        } else if (mod && (e.key === '=' || e.key === '+')) {
            e.preventDefault();
            adjustCodeZoom(1);
        } else if (mod && e.key === '-') {
            e.preventDefault();
            adjustCodeZoom(-1);
        } else if (mod && e.key === '0') {
            e.preventDefault();
            resetCodeZoom();
        } else if (e.altKey && (e.key === 'e' || e.key === 'E')) {
            e.preventDefault();
            jumpToEmptyLine(e.shiftKey ? -1 : 1);
        }
    });
}

function setupTauriListeners() {
    if (window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.listen) {
        const overlay = document.getElementById('window-drag-overlay');
        window.__TAURI__.event.listen('tauri-drag-enter', () => {
            if (overlay) overlay.classList.add('active');
        });
        window.__TAURI__.event.listen('tauri-drag-leave', () => {
            clearDragOverlay();
        });
        window.__TAURI__.event.listen('tauri-file-drop', (event) => {
            clearDragOverlay();
            handleTauriDroppedPaths(event.payload);
        });
        window.__TAURI__.event.listen('tauri://drag-drop', (event) => {
            clearDragOverlay();
            if (event && event.payload && event.payload.paths) {
                handleTauriDroppedPaths(event.payload.paths);
            }
        });
    }
}

document.addEventListener('DOMContentLoaded', () => {
    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            if (window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke) {
                window.__TAURI__.core.invoke('show_main_window').catch(() => {});
            }
        });
    });

    loadUserPreferences();
    renderRecentStrips();
    renderFilteredBatchTable();
    setupAccessibleTabs();
    setupGuideModal();
    setupSortableTableControls();
    setupDialogLightDismissFallback();
    setupPopoverMenus();
    bindEvents();
    setupTauriListeners();

    if (window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke) {
        apiCall('get-startup-paths')
            .then((paths) => {
                if (Array.isArray(paths) && paths.length > 0) {
                    handleTauriDroppedPaths(paths);
                } else {
                    switchTab('file');
                }
            })
            .catch(() => switchTab('file'));
    } else {
        switchTab('file');
    }
});
