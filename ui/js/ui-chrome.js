'use strict';

function setupDialogLightDismissFallback() {
    if (!('closedBy' in HTMLDialogElement.prototype)) {
        const isOutside = (e, dialog) => {
            const r = dialog.getBoundingClientRect();
            return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        };
        for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
            let pressedOutside = false;
            dialog.addEventListener('pointerdown', (e) => {
                pressedOutside = isOutside(e, dialog);
            });
            dialog.addEventListener('pointerup', (e) => {
                if (pressedOutside && isOutside(e, dialog)) dialog.close();
                pressedOutside = false;
            });
        }
    }
}


function setupAccessibleTabs() {
    const tabButtons = Array.from(document.querySelectorAll('.tab-nav [role="tab"]'));
    tabButtons.forEach((btn, idx) => {
        btn.addEventListener('keydown', (e) => {
            let nextIdx = null;
            if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabButtons.length;
            else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabButtons.length) % tabButtons.length;
            else if (e.key === 'Home') nextIdx = 0;
            else if (e.key === 'End') nextIdx = tabButtons.length - 1;
            if (nextIdx !== null) {
                e.preventDefault();
                const nextBtn = tabButtons[nextIdx];
                nextBtn.click();
                nextBtn.focus();
            }
        });
    });
}

function getActiveTabId() {
    if (document.getElementById('tab-batch')?.classList.contains('active')) return 'batch';
    if (document.getElementById('tab-paste')?.classList.contains('active')) return 'paste';
    return 'file';
}

function switchTab(tabId) {
    if (tabId === 'drop') tabId = 'file';

    document.querySelectorAll('.tab-nav .tab-btn').forEach((b) => {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
        b.setAttribute('tabindex', '-1');
    });
    document.querySelectorAll('.tab-content').forEach((c) => c.classList.remove('active'));

    const targetBtn = document.getElementById('tab-btn-' + tabId);
    if (targetBtn) {
        targetBtn.classList.add('active');
        targetBtn.setAttribute('aria-selected', 'true');
        targetBtn.setAttribute('tabindex', '0');
    }
    const targetContent = document.getElementById('tab-' + tabId);
    if (targetContent) {
        targetContent.classList.add('active');
    }
}

function toggleDialog(id) {
    const dialog = document.getElementById(id);
    if (!dialog) return;
    if (dialog.open) {
        dialog.close();
    } else {
        const otherId = id === 'help-modal' ? 'connect-modal' : 'help-modal';
        const other = document.getElementById(otherId);
        if (other && other.open) other.close();
        dialog.showModal();
    }
}

let activeGuideHubApi = null;

function toggleHelpModal(preferredMode) {
    const dialog = document.getElementById('help-modal');
    if (!dialog) return;
    if (typeof syncSettingsModalFromState === 'function') syncSettingsModalFromState();
    if (dialog.open) {
        if (preferredMode && activeGuideHubApi && activeGuideHubApi.getMode() !== preferredMode) {
            activeGuideHubApi.setMode(preferredMode);
            return;
        }
        dialog.close();
        return;
    }
    const connect = document.getElementById('connect-modal');
    if (connect && connect.open) connect.close();
    if (preferredMode && activeGuideHubApi) {
        activeGuideHubApi.setMode(preferredMode);
    }
    dialog.showModal();
}

function toggleConnectModal() {
    toggleDialog('connect-modal');
}

function confirmDiscardDirty(message) {
    if (!isFileDirty) return Promise.resolve(true);
    const dialog = document.getElementById('confirm-modal');
    if (!dialog || typeof dialog.showModal !== 'function') {
        return Promise.resolve(window.confirm(message || 'You have unsaved edits. Discard changes?'));
    }
    const msgEl = document.getElementById('confirm-modal-message');
    if (msgEl) {
        msgEl.textContent = message || 'You have unsaved edits in the current file. Discard changes and continue?';
    }
    return new Promise((resolve) => {
        dialog.returnValue = '';
        const onClose = () => {
            const confirmed = dialog.returnValue === 'confirm';
            dialog.returnValue = '';
            resolve(confirmed);
        };
        dialog.addEventListener('close', onClose, { once: true });
        dialog.showModal();
    });
}

function setupPopoverMenus() {
    const hasNativePopover = Object.hasOwn(HTMLElement.prototype, 'popover');
    const hasInvoker = 'commandForElement' in HTMLButtonElement.prototype;
    const hasAnchorPos = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('position-area', 'block-end');
    const hasFocusGroup = 'focusGroup' in HTMLElement.prototype;

    const pairs = [
        { btn: document.getElementById('btn-clean-tools'), menu: document.getElementById('clean-tools-menu') },
        { btn: document.getElementById('btn-live-tools'), menu: document.getElementById('live-tools-menu') },
    ];

    const positionMenuFallback = (btn, menu) => {
        if (hasAnchorPos) return;
        const rect = btn.getBoundingClientRect();
        menu.style.top = '0px';
        menu.style.left = '0px';
        const mRect = menu.getBoundingClientRect();
        let top = rect.bottom + 6;
        if (top + mRect.height > window.innerHeight - 8) {
            top = Math.max(8, rect.top - mRect.height - 6);
        }
        let left = rect.right - mRect.width;
        if (left < 8) left = Math.min(rect.left, window.innerWidth - mRect.width - 8);
        left = Math.max(8, Math.min(left, window.innerWidth - mRect.width - 8));
        menu.style.top = `${Math.round(top)}px`;
        menu.style.left = `${Math.round(left)}px`;
    };

    const closeFallbackMenu = (btn, menu) => {
        if (hasNativePopover) {
            if (menu.matches(':popover-open')) menu.hidePopover();
        } else {
            menu.classList.remove('is-open');
            btn.setAttribute('aria-expanded', 'false');
        }
    };

    pairs.forEach(({ btn, menu }) => {
        if (!btn || !menu) return;

        if (hasNativePopover) {
            menu.addEventListener('toggle', (e) => {
                const open = e.newState === 'open';
                btn.setAttribute('aria-expanded', open ? 'true' : 'false');
                if (open) positionMenuFallback(btn, menu);
            });
            if (!hasInvoker) {
                btn.addEventListener('click', () => {
                    if (menu.matches(':popover-open')) menu.hidePopover();
                    else menu.showPopover({ source: btn });
                });
            }
        } else {
            menu.removeAttribute('popover');
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const willOpen = !menu.classList.contains('is-open');
                pairs.forEach((p) => {
                    if (p.menu && p.menu !== menu) closeFallbackMenu(p.btn, p.menu);
                });
                menu.classList.toggle('is-open', willOpen);
                btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
                if (willOpen) positionMenuFallback(btn, menu);
            });
            document.addEventListener('click', (e) => {
                if (!menu.classList.contains('is-open')) return;
                if (!menu.contains(e.target) && !btn.contains(e.target)) {
                    closeFallbackMenu(btn, menu);
                }
            });
        }

        if (!hasFocusGroup) {
            const list = menu.querySelector('[focusgroup~="menu"]');
            if (list) {
                list.setAttribute('role', 'menu');
                list.querySelectorAll('button:not([role])').forEach((item) => item.setAttribute('role', 'menuitem'));
                list.addEventListener('keydown', (e) => {
                    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
                    const items = Array.from(list.querySelectorAll('button:not(:disabled)'));
                    if (!items.length) return;
                    const current = items.indexOf(document.activeElement);
                    let next = 0;
                    if (e.key === 'Home') next = 0;
                    else if (e.key === 'End') next = items.length - 1;
                    else if (current < 0) next = e.key === 'ArrowUp' ? items.length - 1 : 0;
                    else next = (current + (e.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
                    e.preventDefault();
                    items[next].focus();
                });
            }
        }

        menu.addEventListener('click', (e) => {
            const item = e.target.closest('[data-transform]');
            if (!item) return;
            const action = item.dataset.transform;
            const target = item.dataset.target || 'file';
            closeFallbackMenu(btn, menu);
            applyTextTransform(target, action);
        });
    });
}


function renderIgnoredFoldersEditor() {
    const listEl = document.getElementById('setting-ignored-folders-list');
    const countEl = document.getElementById('setting-ignored-folders-count');
    const resetBtn = document.getElementById('setting-reset-ignored-folders');
    if (countEl) {
        countEl.textContent = `${ignoredFolders.length} active`;
    }
    if (resetBtn) {
        const isDefault =
            ignoredFolders.length === DEFAULT_IGNORED_FOLDERS.length &&
            ignoredFolders.every((name, idx) => name === DEFAULT_IGNORED_FOLDERS[idx]);
        resetBtn.disabled = isDefault;
    }
    if (!listEl) return;
    if (!ignoredFolders.length) {
        listEl.innerHTML = '<span class="ignored-folders-empty">No folders ignored automatically.</span>';
        return;
    }
    listEl.innerHTML = ignoredFolders
        .map(
            (name) =>
                `<span class="doc-chip doc-chip--removable"><span>${escapeHtml(name)}</span><button type="button" class="doc-chip-remove" data-remove-ignored-folder="${escapeHtml(name)}" aria-label="Remove ${escapeHtml(name)} from ignored folders">×</button></span>`
        )
        .join('');
}

function setupGuideModal() {
    const modal = document.getElementById('help-modal');
    if (!modal) return;

    const modeButtons = Array.from(modal.querySelectorAll('.guide-mode-btn[data-hub-mode]'));
    const sidebarGroups = Array.from(modal.querySelectorAll('.guide-sidebar-group[data-sidebar-group]'));
    const navButtons = Array.from(modal.querySelectorAll('.guide-sidebar [role="tab"]'));
    const panels = Array.from(modal.querySelectorAll('.guide-panel'));
    const searchInput = document.getElementById('guide-search-input');
    const searchCount = document.getElementById('guide-search-count');
    const clearBtn = document.getElementById('guide-search-clear');
    const contentEl = modal.querySelector('.guide-content');
    const emptyState = document.getElementById('guide-empty-state');

    let activeHubMode = 'settings';
    const lastTabByMode = {
        settings: 'appearance',
        guide: 'single-file',
    };
    const autoOpenedDetails = new Set();

    const getModeButtons = (mode) => navButtons.filter((b) => b.dataset.hubMode === mode);

    const activateGuideTab = (tabId) => {
        const targetBtn = navButtons.find((b) => b.dataset.guideTab === tabId);
        if (targetBtn && targetBtn.dataset.hubMode) {
            activeHubMode = targetBtn.dataset.hubMode;
            lastTabByMode[activeHubMode] = tabId;
        }
        modeButtons.forEach((mb) => {
            const isActive = mb.dataset.hubMode === activeHubMode;
            mb.classList.toggle('active', isActive);
            mb.setAttribute('aria-selected', isActive ? 'true' : 'false');
            mb.setAttribute('tabindex', isActive ? '0' : '-1');
        });
        sidebarGroups.forEach((grp) => {
            setHidden(grp, grp.dataset.sidebarGroup !== activeHubMode);
        });
        navButtons.forEach((b) => {
            const isActive = b.dataset.guideTab === tabId;
            b.classList.toggle('active', isActive);
            b.setAttribute('aria-selected', isActive ? 'true' : 'false');
            b.setAttribute('tabindex', isActive ? '0' : '-1');
        });
        panels.forEach((panel) => {
            panel.classList.remove('is-hidden');
            panel.classList.toggle('active', panel.id === `guide-panel-${tabId}`);
        });
        if (contentEl) contentEl.scrollTop = 0;
    };

    const restoreAutoOpenedDetails = () => {
        autoOpenedDetails.forEach((d) => {
            d.open = false;
        });
        autoOpenedDetails.clear();
    };

    const clearGuideSearch = () => {
        if (searchInput) searchInput.value = '';
        setHidden(clearBtn, true);
        setHidden(searchCount, true);
        if (searchCount) searchCount.textContent = '';
        if (contentEl) contentEl.classList.remove('guide-searching');
        setHidden(emptyState, true);
        restoreAutoOpenedDetails();
        modal.querySelectorAll('.guide-panel, .doc-card, .setting-row, .guide-kv-row, .shortcut-item, .cli-example-row').forEach((el) => {
            el.classList.remove('is-hidden');
        });
        activateGuideTab(lastTabByMode[activeHubMode]);
    };

    const setHubMode = (mode) => {
        const nextMode = mode === 'guide' ? 'guide' : 'settings';
        if (searchInput && searchInput.value.trim()) {
            clearGuideSearch();
        }
        activeHubMode = nextMode;
        activateGuideTab(lastTabByMode[nextMode]);
    };

    activeGuideHubApi = {
        getMode: () => activeHubMode,
        setMode: setHubMode,
    };

    const applyGuideSearch = () => {
        const q = (searchInput?.value || '').trim().toLowerCase();
        setHidden(clearBtn, !q);
        if (!q) {
            clearGuideSearch();
            return;
        }
        if (contentEl) contentEl.classList.add('guide-searching');
        restoreAutoOpenedDetails();
        let matchCardCount = 0;

        panels.forEach((panel) => {
            let panelHasMatch = false;
            panel.querySelectorAll('.doc-card').forEach((card) => {
                const cardMatches = card.textContent.toLowerCase().includes(q);
                card.classList.toggle('is-hidden', !cardMatches);
                if (cardMatches) {
                    panelHasMatch = true;
                    matchCardCount++;
                    card.querySelectorAll('details.doc-details').forEach((d) => {
                        if (!d.open) {
                            d.open = true;
                            autoOpenedDetails.add(d);
                        }
                    });
                    ['.setting-row', '.guide-kv-row', '.shortcut-item', '.cli-example-row'].forEach((sel) => {
                        const items = card.querySelectorAll(sel);
                        if (items.length > 0) {
                            const anyItem = Array.from(items).some((it) => it.textContent.toLowerCase().includes(q));
                            items.forEach((it) => {
                                it.classList.toggle('is-hidden', anyItem && !it.textContent.toLowerCase().includes(q));
                            });
                        }
                    });
                }
            });
            panel.classList.toggle('is-hidden', !panelHasMatch);
        });

        if (searchCount) {
            searchCount.textContent = `${matchCardCount} match${matchCardCount === 1 ? '' : 'es'}`;
            setHidden(searchCount, false);
        }
        setHidden(emptyState, matchCardCount > 0);
    };

    modeButtons.forEach((btn, idx) => {
        btn.addEventListener('click', () => setHubMode(btn.dataset.hubMode));
        btn.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                e.preventDefault();
                const nextBtn = modeButtons[(idx + 1) % modeButtons.length];
                setHubMode(nextBtn.dataset.hubMode);
                nextBtn.focus();
            }
        });
    });

    navButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
            if (searchInput && searchInput.value.trim()) {
                clearGuideSearch();
            }
            activateGuideTab(btn.dataset.guideTab);
        });
        btn.addEventListener('keydown', (e) => {
            const visible = getModeButtons(btn.dataset.hubMode || activeHubMode);
            const idx = visible.indexOf(btn);
            if (idx < 0) return;
            let nextIdx = null;
            if (e.key === 'ArrowDown' || e.key === 'ArrowRight') nextIdx = (idx + 1) % visible.length;
            else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') nextIdx = (idx - 1 + visible.length) % visible.length;
            else if (e.key === 'Home') nextIdx = 0;
            else if (e.key === 'End') nextIdx = visible.length - 1;
            if (nextIdx !== null) {
                e.preventDefault();
                const nextBtn = visible[nextIdx];
                if (searchInput && searchInput.value.trim()) clearGuideSearch();
                activateGuideTab(nextBtn.dataset.guideTab);
                nextBtn.focus();
            }
        });
    });

    searchInput?.addEventListener('input', applyGuideSearch);
    clearBtn?.addEventListener('click', () => {
        clearGuideSearch();
        searchInput?.focus();
    });

    modal.addEventListener('click', (e) => {
        const copyBtn = e.target.closest('[data-copy-cli]');
        if (copyBtn) {
            const cmd = copyBtn.dataset.copyCli || '';
            navigator.clipboard
                .writeText(cmd)
                .then(() => showToast(`Copied: ${cmd}`))
                .catch(() => showToast('Could not copy command'));
        }
    });

    document.getElementById('guide-open-connect')?.addEventListener('click', () => {
        modal.close();
        toggleConnectModal();
    });

    // Helper to restore panels hidden during search when closing dialog
    modal.addEventListener('close', () => {
        panels.forEach((panel) => panel.classList.remove('is-hidden'));
        if (searchInput && searchInput.value.trim()) clearGuideSearch();
        else restoreAutoOpenedDetails();
    });

    // Interactive synced settings bindings
    const bindMirroredToggle = (settingId, mainId, onAfter) => {
        const settingEl = document.getElementById(settingId);
        const mainEl = document.getElementById(mainId);
        if (!settingEl || !mainEl) return;
        settingEl.addEventListener('change', () => {
            mainEl.checked = settingEl.checked;
            mainEl.dispatchEvent(new Event('change'));
            if (onAfter) onAfter();
        });
        mainEl.addEventListener('change', () => {
            settingEl.checked = mainEl.checked;
        });
    };

    bindMirroredToggle('setting-opt-ws', 'opt-ws');
    bindMirroredToggle('setting-opt-editor', 'opt-editor');
    bindMirroredToggle('setting-opt-recursive', 'opt-recursive');
    bindMirroredToggle('setting-hide-bin', 'batch-hide-bin');

    const wrapSetting = document.getElementById('setting-wrap-lines');
    wrapSetting?.addEventListener('change', () => {
        if (wrapSetting.checked !== isWrapped) {
            toggleLineWrap();
        }
    });

    const ignoreSetting = document.getElementById('setting-custom-ignores');
    const ignoreMain = document.getElementById('batch-ignore-input');
    const applyIgnoreSetting = (rescan) => {
        if (!ignoreSetting || !ignoreMain) return;
        ignoreMain.value = ignoreSetting.value;
        ignoreMain.dispatchEvent(new Event('input'));
        saveUserPreferences();
        if (rescan && currentBatchDir) {
            scanPathFolder(currentBatchDir, true);
            showToast('Ignore patterns applied');
        } else if (rescan) {
            showToast('Ignore patterns saved');
        }
    };
    if (ignoreSetting && ignoreMain) {
        ignoreSetting.addEventListener('input', () => {
            ignoreMain.value = ignoreSetting.value;
            ignoreMain.dispatchEvent(new Event('input'));
        });
        ignoreSetting.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                applyIgnoreSetting(true);
            }
        });
        ignoreSetting.addEventListener('blur', () => {
            saveUserPreferences();
        });
        ignoreMain.addEventListener('input', () => {
            if (document.activeElement !== ignoreSetting) {
                ignoreSetting.value = ignoreMain.value;
            }
        });
    }
    document.getElementById('setting-apply-ignores')?.addEventListener('click', () => applyIgnoreSetting(true));

    const addIgnoredInput = document.getElementById('setting-add-ignored-folder');
    const addIgnoredFoldersFromInput = () => {
        if (!addIgnoredInput) return;
        const incoming = sanitizeIgnoredFolders(addIgnoredInput.value.split(','));
        if (!incoming.length) return;
        const existing = new Set(ignoredFolders);
        let added = 0;
        for (const folder of incoming) {
            if (!existing.has(folder)) {
                ignoredFolders.push(folder);
                existing.add(folder);
                added++;
            }
        }
        addIgnoredInput.value = '';
        if (added > 0) {
            saveUserPreferences();
            renderIgnoredFoldersEditor();
            if (currentBatchDir) scanPathFolder(currentBatchDir, true);
            showToast(`Added ${added} ignored folder${added === 1 ? '' : 's'}`);
        } else {
            showToast('Folder already in ignored list');
        }
    };
    addIgnoredInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            addIgnoredFoldersFromInput();
        }
    });
    document.getElementById('setting-add-ignored-folder-btn')?.addEventListener('click', addIgnoredFoldersFromInput);
    document.getElementById('setting-ignored-folders-list')?.addEventListener('click', (e) => {
        const removeBtn = e.target.closest('[data-remove-ignored-folder]');
        if (!removeBtn) return;
        const target = removeBtn.dataset.removeIgnoredFolder;
        ignoredFolders = ignoredFolders.filter((f) => f !== target);
        saveUserPreferences();
        renderIgnoredFoldersEditor();
        if (currentBatchDir) scanPathFolder(currentBatchDir, true);
    });
    document.getElementById('setting-reset-ignored-folders')?.addEventListener('click', () => {
        ignoredFolders = DEFAULT_IGNORED_FOLDERS.slice();
        saveUserPreferences();
        renderIgnoredFoldersEditor();
        if (currentBatchDir) scanPathFolder(currentBatchDir, true);
        showToast('Default ignored folders restored');
    });

    document.getElementById('setting-zoom-slider')?.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        if (!Number.isNaN(val)) applyCodeZoom(val);
    });
    document.getElementById('setting-zoom-out')?.addEventListener('click', () => adjustCodeZoom(-1));
    document.getElementById('setting-zoom-in')?.addEventListener('click', () => adjustCodeZoom(1));
    document.getElementById('setting-zoom-reset')?.addEventListener('click', () => resetCodeZoom());

    document.getElementById('setting-clear-recents')?.addEventListener('click', () => {
        clearRecentEntries(STORAGE_KEYS.recentFiles);
        clearRecentEntries(STORAGE_KEYS.recentFolders);
        showToast('Recent files & folders cleared');
    });

    document.getElementById('setting-reset-all')?.addEventListener('click', () => {
        resetAllPreferences();
    });

    syncSettingsModalFromState();
}
