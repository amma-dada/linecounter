'use strict';

function getFileExtClientSide(filename) {
    const base = getPathBasename(filename || '').toLowerCase();
    const idx = base.lastIndexOf('.');
    return idx > 0 ? base.slice(idx + 1) : '';
}

function isBinaryExtensionClientSide(ext) {
    return [
        'png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp', 'ico', 'tiff', 'tif', 'avif',
        'mp3', 'wav', 'flac', 'ogg', 'aac', 'm4a', 'wma', 'mid', 'midi',
        'mp4', 'mkv', 'avi', 'mov', 'wmv', 'webm', 'flv', 'ogv',
        'zip', 'tar', 'gz', 'bz2', 'xz', '7z', 'rar', 'zst', 'jar', 'war', 'apk',
        'exe', 'dll', 'so', 'dylib', 'bin', 'o', 'a', 'lib', 'obj', 'pdb', 'class', 'pyc', 'wasm',
        'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp',
        'woff', 'woff2', 'ttf', 'otf', 'eot',
        'sqlite', 'sqlite3', 'db', 'iso', 'dmg', 'img', 'msi', 'deb', 'rpm',
    ].includes(ext);
}

function isDiagramExtension(ext) {
    return ['svg', 'mmd', 'mermaid', 'excalidraw', 'drawio'].includes(ext);
}

function isVisualDiagramFile(filename) {
    const ext = getFileExtClientSide(filename);
    return isDiagramExtension(ext) || ext === 'md' || ext === 'markdown';
}

function revokeActiveBlobUrl() {
    if (activeBlobUrl) {
        try {
            URL.revokeObjectURL(activeBlobUrl);
        } catch (_) {}
        activeBlobUrl = null;
    }
}

function cleanupAudioVisualizer() {
    if (typeof audioVizCleanup === 'function') {
        try {
            audioVizCleanup();
        } catch (_) {}
        audioVizCleanup = null;
    }
}

function cleanupBinaryAndVisualState() {
    cleanupAudioVisualizer();
    revokeActiveBlobUrl();
    currentBinaryInfo = null;
    activeBinarySubtab = 'preview';
    mediaZoom = 1;
}

function base64ToBlobUrl(b64, mimeType) {
    const binaryStr = atob(b64);
    const len = binaryStr.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mimeType || 'application/octet-stream' });
    return URL.createObjectURL(blob);
}

function formatHexAndStringsFromBytes(bytes) {
    const hexSlice = bytes.subarray(0, Math.min(bytes.length, 4096));
    const hex_rows = [];
    for (let offset = 0; offset < hexSlice.length; offset += 16) {
        const chunk = hexSlice.subarray(offset, offset + 16);
        const hexParts = [];
        let ascii = '';
        for (let i = 0; i < 16; i++) {
            if (i < chunk.length) {
                const b = chunk[i];
                hexParts.push(b.toString(16).padStart(2, '0'));
                ascii += b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.';
            } else {
                hexParts.push('  ');
                ascii += ' ';
            }
            if (i === 7) hexParts.push('');
        }
        hex_rows.push({
            offset: offset.toString(16).padStart(8, '0'),
            hex: hexParts.join(' '),
            ascii,
        });
    }

    const strLimit = Math.min(bytes.length, 262144);
    const strings = [];
    let current = '';
    for (let i = 0; i < strLimit && strings.length < 400; i++) {
        const b = bytes[i];
        if (b >= 0x20 && b <= 0x7e) {
            current += String.fromCharCode(b);
            if (current.length >= 200) {
                strings.push(current);
                current = '';
            }
        } else {
            if (current.length >= 4) strings.push(current);
            current = '';
        }
    }
    if (current.length >= 4 && strings.length < 400) strings.push(current);

    return { hex_rows, strings };
}

function computeEntropyFromBytes(bytes) {
    if (!bytes.length) return 0;
    const sampleLen = Math.min(bytes.length, 262144);
    const counts = new Uint32Array(256);
    for (let i = 0; i < sampleLen; i++) counts[bytes[i]]++;
    let entropy = 0;
    for (let i = 0; i < 256; i++) {
        if (!counts[i]) continue;
        const p = counts[i] / sampleLen;
        entropy -= p * Math.log2(p);
    }
    return Number(entropy.toFixed(3));
}

function classifyClientMediaKind(ext) {
    if (['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp', 'ico', 'avif', 'tiff', 'tif'].includes(ext)) return 'image';
    if (['mp3', 'wav', 'flac', 'ogg', 'aac', 'm4a', 'wma', 'mid', 'midi'].includes(ext)) return 'audio';
    if (['mp4', 'webm', 'mkv', 'mov', 'avi', 'wmv', 'ogv', 'flv'].includes(ext)) return 'video';
    if (ext === 'pdf') return 'pdf';
    if (['zip', 'jar', 'war', 'apk', 'docx', 'xlsx', 'pptx', '7z', 'rar', 'tar', 'gz'].includes(ext)) return 'archive';
    if (['exe', 'dll', 'so', 'dylib', 'wasm'].includes(ext)) return 'executable';
    if (['sqlite', 'sqlite3', 'db'].includes(ext)) return 'database';
    return 'binary';
}

function inferMimeTypeClientSide(ext) {
    const map = {
        png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
        webp: 'image/webp', bmp: 'image/bmp', ico: 'image/x-icon', avif: 'image/avif',
        mp3: 'audio/mpeg', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg',
        m4a: 'audio/mp4', aac: 'audio/aac', mid: 'audio/midi', midi: 'audio/midi',
        mp4: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', mov: 'video/quicktime',
        avi: 'video/x-msvideo', ogv: 'video/ogg', pdf: 'application/pdf',
    };
    return map[ext] || 'application/octet-stream';
}

async function inspectBinaryFileClientSide(file) {
    const ext = getFileExtClientSide(file.name);
    const media_kind = classifyClientMediaKind(ext);
    const mime_type = file.type || inferMimeTypeClientSide(ext);
    const sampleSize = Math.min(file.size, 262144);
    const sampleBuf = await file.slice(0, sampleSize).arrayBuffer();
    const sampleBytes = new Uint8Array(sampleBuf);
    const magic_hex = Array.from(sampleBytes.subarray(0, Math.min(16, sampleBytes.length)))
        .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
        .join(' ');
    const { hex_rows, strings } = formatHexAndStringsFromBytes(sampleBytes);
    const entropy = computeEntropyFromBytes(sampleBytes);

    let sha256 = 'Unavailable (file > 25 MB)';
    if (file.size <= 25 * 1024 * 1024 && window.crypto?.subtle) {
        try {
            const fullBuf = file.size === sampleSize ? sampleBuf : await file.arrayBuffer();
            const digest = await window.crypto.subtle.digest('SHA-256', fullBuf);
            sha256 = Array.from(new Uint8Array(digest))
                .map((b) => b.toString(16).padStart(2, '0'))
                .join('');
        } catch (_) {}
    }

    const metadata = [];
    if (file.lastModified) {
        metadata.push(['Modified', new Date(file.lastModified).toLocaleString()]);
    }
    if (media_kind === 'image' && sampleBytes.length >= 24 && sampleBytes[0] === 0x89 && sampleBytes[1] === 0x50) {
        const w = (sampleBytes[16] << 24) | (sampleBytes[17] << 16) | (sampleBytes[18] << 8) | sampleBytes[19];
        const h = (sampleBytes[20] << 24) | (sampleBytes[21] << 16) | (sampleBytes[22] << 8) | sampleBytes[23];
        if (w > 0 && h > 0) metadata.push(['Dimensions', `${w} × ${h} px`]);
    }

    const playable = ['image', 'audio', 'video', 'pdf'].includes(media_kind);
    const preview_too_large = file.size > 50 * 1024 * 1024;

    return {
        filename: file.name,
        media_kind,
        mime_type,
        format_label: detectLanguageClientSide(file.name),
        file_size_bytes: file.size,
        file_size_formatted: formatBytesClientSide(file.size),
        magic_hex,
        sha256,
        entropy,
        metadata,
        preview_base64: null,
        preview_too_large,
        hex_rows,
        strings,
        _sourceFile: playable && !preview_too_large ? file : null,
    };
}

async function loadAndRenderBinaryInspector() {
    const container = document.getElementById('preview-lines');
    if (!container || !currentStats) return;

    const targetPath = currentPath;
    const targetFile = currentFile;
    container.classList.add('has-lines');
    setHidden(container, false);
    container.innerHTML = '<div class="viewer-empty-msg">Inspecting binary / media file...</div>';

    try {
        let info;
        if (targetPath && window.__TAURI__) {
            info = await apiCall('inspect-binary', { path: targetPath });
            if (currentPath !== targetPath || !currentStats?.is_binary) return;
        } else if (targetFile) {
            info = await inspectBinaryFileClientSide(targetFile);
            if (currentFile !== targetFile || !currentStats?.is_binary) return;
        } else {
            container.innerHTML = '<div class="viewer-empty-msg">Binary file detected (no file handle available)</div>';
            return;
        }

        currentBinaryInfo = info;
        const langEl = document.getElementById('m-lang');
        if (langEl && info.format_label) langEl.innerText = info.format_label;
        const endEl = document.getElementById('m-ending');
        if (endEl && info.media_kind) endEl.innerText = info.media_kind.toUpperCase();

        const isPlayable = ['image', 'audio', 'video', 'pdf'].includes(info.media_kind);
        activeBinarySubtab = isPlayable ? 'preview' : 'metadata';
        mediaZoom = 1;
        renderBinaryInspector(info);
    } catch (err) {
        container.innerHTML = `<div class="viewer-empty-msg">Could not inspect binary file: ${escapeHtml(String(err))}</div>`;
    }
}

function attachAudioVisualizer(audioEl, canvasEl) {
    if (!audioEl || !canvasEl) return;
    const ctx2d = canvasEl.getContext('2d');
    if (!ctx2d) return;

    let audioCtx = null;
    let analyser = null;
    let rafId = null;
    let dataArray = null;

    const drawIdle = () => {
        const w = canvasEl.width;
        const h = canvasEl.height;
        ctx2d.clearRect(0, 0, w, h);
        const barCount = 48;
        const gap = 3;
        const barW = (w - gap * (barCount - 1)) / barCount;
        const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent-primary').trim() || '#6366f1';
        ctx2d.fillStyle = accent;
        ctx2d.globalAlpha = 0.28;
        for (let i = 0; i < barCount; i++) {
            const barH = 10 + Math.sin(i * 0.45) * 6 + Math.cos(i * 0.2) * 4;
            ctx2d.fillRect(i * (barW + gap), (h - barH) / 2, barW, barH);
        }
        ctx2d.globalAlpha = 1;
    };

    const stopLoop = () => {
        if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
    };

    const renderFrame = () => {
        if (!analyser || audioEl.paused || audioEl.ended) {
            stopLoop();
            return;
        }
        analyser.getByteFrequencyData(dataArray);
        const w = canvasEl.width;
        const h = canvasEl.height;
        ctx2d.clearRect(0, 0, w, h);

        const bars = 48;
        const gap = 3;
        const barW = (w - gap * (bars - 1)) / bars;
        const styles = getComputedStyle(document.documentElement);
        const accent1 = styles.getPropertyValue('--accent-primary').trim() || '#6366f1';
        const accent2 = styles.getPropertyValue('--accent-metric').trim() || '#818cf8';
        const grad = ctx2d.createLinearGradient(0, h, 0, 0);
        grad.addColorStop(0, accent1);
        grad.addColorStop(1, accent2);
        ctx2d.fillStyle = grad;

        const step = Math.max(1, Math.floor(dataArray.length / bars));
        for (let i = 0; i < bars; i++) {
            const val = dataArray[Math.min(i * step, dataArray.length - 1)] || 0;
            const barH = Math.max(6, (val / 255) * (h - 14));
            ctx2d.fillRect(i * (barW + gap), h - barH - 4, barW, barH);
        }
        rafId = requestAnimationFrame(renderFrame);
    };

    const onPlay = () => {
        try {
            if (!audioCtx) {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (AudioCtx) {
                    audioCtx = new AudioCtx();
                    const source = audioCtx.createMediaElementSource(audioEl);
                    analyser = audioCtx.createAnalyser();
                    analyser.fftSize = 128;
                    dataArray = new Uint8Array(analyser.frequencyBinCount);
                    source.connect(analyser);
                    analyser.connect(audioCtx.destination);
                }
            }
            if (audioCtx && audioCtx.state === 'suspended') {
                audioCtx.resume().catch(() => {});
            }
            if (analyser) renderFrame();
        } catch (_) {}
    };

    const onPause = () => stopLoop();

    drawIdle();
    audioEl.addEventListener('play', onPlay);
    audioEl.addEventListener('pause', onPause);
    audioEl.addEventListener('ended', onPause);

    audioVizCleanup = () => {
        stopLoop();
        audioEl.removeEventListener('play', onPlay);
        audioEl.removeEventListener('pause', onPause);
        audioEl.removeEventListener('ended', onPause);
        try {
            audioEl.pause();
        } catch (_) {}
        if (audioCtx) {
            audioCtx.close().catch(() => {});
            audioCtx = null;
        }
    };
}

function renderBinaryInspector(info) {
    const container = document.getElementById('preview-lines');
    if (!container || !info) return;

    cleanupAudioVisualizer();
    revokeActiveBlobUrl();

    if (info._sourceFile) {
        activeBlobUrl = URL.createObjectURL(info._sourceFile);
    } else if (info.preview_base64) {
        try {
            activeBlobUrl = base64ToBlobUrl(info.preview_base64, info.mime_type);
        } catch (_) {
            activeBlobUrl = null;
        }
    }

    const isPlayable = ['image', 'audio', 'video', 'pdf'].includes(info.media_kind);
    const tabs = [];
    if (isPlayable) tabs.push({ id: 'preview', label: 'Preview' });
    tabs.push({ id: 'metadata', label: 'Metadata' });
    tabs.push({ id: 'hex', label: `Hex (${info.hex_rows?.length || 0})` });
    tabs.push({ id: 'strings', label: `Strings (${info.strings?.length || 0})` });

    const entropyHint =
        info.entropy >= 7.5
            ? 'High (compressed / encrypted)'
            : info.entropy >= 5.0
              ? 'Moderate (binary data)'
              : 'Low (structured / sparse)';

    let bodyHtml = '';
    if (activeBinarySubtab === 'preview' && isPlayable) {
        if (info.preview_too_large) {
            bodyHtml = `<div class="media-stage media-stage--dark"><div class="viewer-empty-msg">Media file (${escapeHtml(info.file_size_formatted)}) exceeds the inline preview limit. Switch to Metadata, Hex, or Strings above to inspect it.</div></div>`;
        } else if (!activeBlobUrl) {
            bodyHtml = '<div class="media-stage media-stage--dark"><div class="viewer-empty-msg">Preview buffer unavailable for this file.</div></div>';
        } else if (info.media_kind === 'image') {
            const pct = Math.round(mediaZoom * 100);
            bodyHtml = `
                <div class="media-stage-toolbar">
                    <div class="media-stage-controls">
                        <button type="button" class="pill-btn ${mediaStageBg === 'checker' ? 'active' : ''}" data-media-bg="checker">Checker</button>
                        <button type="button" class="pill-btn ${mediaStageBg === 'dark' ? 'active' : ''}" data-media-bg="dark">Dark</button>
                        <button type="button" class="pill-btn ${mediaStageBg === 'light' ? 'active' : ''}" data-media-bg="light">Light</button>
                    </div>
                    <div class="media-stage-controls">
                        <button type="button" class="pill-btn" data-media-zoom="-0.25">-</button>
                        <button type="button" class="pill-btn" data-media-zoom="fit">${mediaZoom === 1 ? 'Fit' : `${pct}%`}</button>
                        <button type="button" class="pill-btn" data-media-zoom="0.25">+</button>
                    </div>
                </div>
                <div class="media-stage media-stage--${mediaStageBg}">
                    <img id="media-img-el" class="media-img-preview${mediaZoom !== 1 ? ' is-zoomed' : ''}" src="${activeBlobUrl}" alt="${escapeHtml(info.filename)}">
                </div>
            `;
        } else if (info.media_kind === 'audio') {
            bodyHtml = `
                <div class="media-stage media-stage--dark">
                    <div class="media-audio-card">
                        <div class="audio-card-head">
                            <span class="audio-title">${escapeHtml(info.filename)}</span>
                            <span class="audio-sub">${escapeHtml(info.format_label)} • ${escapeHtml(info.file_size_formatted)}</span>
                        </div>
                        <canvas id="audio-viz-canvas" class="audio-visualizer-canvas" width="560" height="110"></canvas>
                        <audio id="audio-player-el" class="media-audio-player" controls src="${activeBlobUrl}"></audio>
                    </div>
                </div>
            `;
        } else if (info.media_kind === 'video') {
            bodyHtml = `
                <div class="media-stage media-stage--dark">
                    <video class="media-video-preview" controls src="${activeBlobUrl}"></video>
                </div>
            `;
        } else if (info.media_kind === 'pdf') {
            bodyHtml = `<iframe class="media-pdf-frame" src="${activeBlobUrl}" title="${escapeHtml(info.filename)}"></iframe>`;
        }
    } else if (activeBinarySubtab === 'hex') {
        const rowsHtml = (info.hex_rows || [])
            .map(
                (r) =>
                    `<tr><td class="hex-offset">${escapeHtml(r.offset)}</td><td class="hex-bytes">${escapeHtml(r.hex)}</td><td class="hex-ascii">${escapeHtml(r.ascii)}</td></tr>`
            )
            .join('');
        bodyHtml = `
            <div class="hex-wrap">
                ${rowsHtml ? `<table class="hex-table"><thead><tr><th>Offset</th><th>Hex Bytes (First 4 KB)</th><th>ASCII</th></tr></thead><tbody>${rowsHtml}</tbody></table>` : '<div class="viewer-empty-msg">Empty binary file (0 bytes)</div>'}
            </div>
        `;
    } else if (activeBinarySubtab === 'strings') {
        const listHtml = (info.strings || [])
            .map((s) => `<button type="button" class="string-row" data-copy-string="${escapeHtml(s)}" title="Click to copy">${escapeHtml(s)}</button>`)
            .join('');
        bodyHtml = `
            <div class="strings-panel">
                <div class="search-input-box">
                    <input type="text" id="strings-filter-input" aria-label="Filter extracted strings" placeholder="Filter printable ASCII strings (click any row to copy)...">
                </div>
                <div class="strings-list" id="strings-list-el">
                    ${listHtml || '<div class="viewer-empty-msg">No printable ASCII strings found</div>'}
                </div>
            </div>
        `;
    } else {
        const extraMeta = (info.metadata || [])
            .map(
                ([k, v]) => `
                <div class="media-meta-item">
                    <span class="media-meta-key">${escapeHtml(k)}</span>
                    <span class="media-meta-val">${escapeHtml(v)}</span>
                </div>`
            )
            .join('');
        bodyHtml = `
            <div class="media-meta-grid">
                <div class="media-meta-item"><span class="media-meta-key">Format</span><span class="media-meta-val">${escapeHtml(info.format_label)}</span></div>
                <div class="media-meta-item"><span class="media-meta-key">MIME Type</span><span class="media-meta-val">${escapeHtml(info.mime_type)}</span></div>
                <div class="media-meta-item"><span class="media-meta-key">File Size</span><span class="media-meta-val">${escapeHtml(info.file_size_formatted)} (${(info.file_size_bytes || 0).toLocaleString()} bytes)</span></div>
                <div class="media-meta-item"><span class="media-meta-key">Shannon Entropy</span><span class="media-meta-val">${info.entropy} bits/byte — ${entropyHint}</span></div>
                <div class="media-meta-item media-meta-item--wide"><span class="media-meta-key">Magic Signature</span><span class="media-meta-val">${escapeHtml(info.magic_hex || 'Empty')}</span></div>
                <div class="media-meta-item media-meta-item--wide"><span class="media-meta-key">SHA-256 Digest</span><span class="media-meta-val">${escapeHtml(info.sha256 || '')}</span></div>
                ${extraMeta}
            </div>
        `;
    }

    container.classList.add('has-lines');
    setHidden(container, false);
    container.innerHTML = `
        <div class="media-inspector">
            <div class="media-header-bar">
                <div class="media-badges">
                    <span class="media-badge media-badge--accent">${escapeHtml(info.format_label)}</span>
                    <span class="media-badge">${escapeHtml(info.file_size_formatted)}</span>
                    <span class="media-badge">Entropy ${info.entropy}</span>
                </div>
                <div class="media-subtabs" role="tablist" aria-label="Binary inspection views">
                    ${tabs
                        .map(
                            (t) =>
                                `<button type="button" class="media-subtab-btn ${activeBinarySubtab === t.id ? 'active' : ''}" data-bin-tab="${t.id}">${escapeHtml(t.label)}</button>`
                        )
                        .join('')}
                </div>
            </div>
            <div class="media-panel-body">${bodyHtml}</div>
        </div>
    `;

    container.querySelectorAll('[data-bin-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
            activeBinarySubtab = btn.dataset.binTab;
            renderBinaryInspector(info);
        });
    });

    container.querySelectorAll('[data-media-bg]').forEach((btn) => {
        btn.addEventListener('click', () => {
            mediaStageBg = btn.dataset.mediaBg;
            renderBinaryInspector(info);
        });
    });

    container.querySelectorAll('[data-media-zoom]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const val = btn.dataset.mediaZoom;
            if (val === 'fit') {
                mediaZoom = 1;
            } else {
                mediaZoom = Math.min(4, Math.max(0.25, mediaZoom + parseFloat(val)));
            }
            const img = document.getElementById('media-img-el');
            if (img) {
                img.classList.toggle('is-zoomed', mediaZoom !== 1);
                img.style.transform = mediaZoom === 1 ? '' : `scale(${mediaZoom})`;
                const fitBtn = container.querySelector('[data-media-zoom="fit"]');
                if (fitBtn) fitBtn.textContent = mediaZoom === 1 ? 'Fit' : `${Math.round(mediaZoom * 100)}%`;
            }
        });
    });

    const imgEl = document.getElementById('media-img-el');
    if (imgEl && mediaZoom !== 1) {
        imgEl.style.transform = `scale(${mediaZoom})`;
    }

    const audioEl = document.getElementById('audio-player-el');
    const canvasEl = document.getElementById('audio-viz-canvas');
    if (audioEl && canvasEl) {
        attachAudioVisualizer(audioEl, canvasEl);
    }

    const stringsInput = document.getElementById('strings-filter-input');
    const stringsList = document.getElementById('strings-list-el');
    if (stringsInput && stringsList) {
        stringsInput.addEventListener('input', () => {
            const q = stringsInput.value.toLowerCase();
            stringsList.querySelectorAll('.string-row').forEach((row) => {
                const match = !q || (row.dataset.copyString || '').toLowerCase().includes(q);
                setHidden(row, !match);
            });
        });
    }
}

function toggleVisualPreview() {
    if (!currentStats || currentStats.is_binary || !isVisualDiagramFile(currentStats.filename)) {
        showToast('Visual preview is available for SVG, Mermaid, Excalidraw, Draw.io, and Markdown files');
        return;
    }
    if (!isVisualPreview && isEditorMode) {
        setEditorUiState(false);
    }
    isVisualPreview = !isVisualPreview;
    const btn = document.getElementById('btn-visual-preview');
    if (btn) {
        btn.classList.toggle('active', isVisualPreview);
        btn.setAttribute('aria-pressed', isVisualPreview ? 'true' : 'false');
    }
    renderPreviewLines();
}

function createSvgEl(tag, attrs = {}, text = null) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (v !== undefined && v !== null) el.setAttribute(k, String(v));
    }
    if (text !== null) el.textContent = String(text);
    return el;
}

function attachSvgArrowDefs(svg, strokeColor) {
    const defs = createSvgEl('defs');
    const marker = createSvgEl('marker', {
        id: 'lc-arrow',
        viewBox: '0 0 10 10',
        refX: '9',
        refY: '5',
        markerWidth: '7',
        markerHeight: '7',
        orient: 'auto-start-reverse',
    });
    marker.appendChild(createSvgEl('path', { d: 'M 0 1.5 L 10 5 L 0 8.5 z', fill: strokeColor }));
    defs.appendChild(marker);
    svg.appendChild(defs);
}

function renderMermaidToSvg(source) {
    const lines = String(source || '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('%%'));
    const header = (lines[0] || '').toLowerCase();
    const svg = createSvgEl('svg', { class: 'diagram-svg-surface' });
    const nodeFill = '#1e293b';
    const nodeStroke = '#818cf8';
    const textFill = '#f8fafc';
    const mutedFill = '#cbd5e1';
    const edgeColor = '#94a3b8';
    attachSvgArrowDefs(svg, edgeColor);

    if (header.startsWith('pie')) {
        const slices = [];
        let title = 'Pie Chart';
        for (const line of lines) {
            if (line.toLowerCase().startsWith('title ')) {
                title = line.slice(6).trim();
                continue;
            }
            const m = line.match(/^"([^"]+)"\s*:\s*([0-9]+(?:\.[0-9]+)?)/);
            if (m) slices.push({ label: m[1], value: parseFloat(m[2]) });
        }
        const total = slices.reduce((a, b) => a + b.value, 0) || 1;
        const colors = ['#6366f1', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#3b82f6'];
        svg.setAttribute('viewBox', '0 0 640 360');
        svg.appendChild(createSvgEl('text', { x: 320, y: 34, fill: textFill, 'font-size': 18, 'font-weight': 700, 'text-anchor': 'middle' }, title));
        let angle = -Math.PI / 2;
        const cx = 200;
        const cy = 195;
        const r = 118;
        slices.forEach((s, idx) => {
            const sweep = (s.value / total) * Math.PI * 2;
            const x1 = cx + r * Math.cos(angle);
            const y1 = cy + r * Math.sin(angle);
            const x2 = cx + r * Math.cos(angle + sweep);
            const y2 = cy + r * Math.sin(angle + sweep);
            const large = sweep > Math.PI ? 1 : 0;
            const pathD = `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
            svg.appendChild(createSvgEl('path', { d: pathD, fill: colors[idx % colors.length], stroke: '#0f172a', 'stroke-width': 2 }));
            const ly = 86 + idx * 28;
            svg.appendChild(createSvgEl('rect', { x: 365, y: ly - 11, width: 14, height: 14, rx: 3, fill: colors[idx % colors.length] }));
            svg.appendChild(createSvgEl('text', { x: 388, y: ly, fill: textFill, 'font-size': 13 }, `${s.label} (${((s.value / total) * 100).toFixed(1)}%)`));
            angle += sweep;
        });
        return svg;
    }

    if (header.startsWith('sequencediagram')) {
        const actors = [];
        const messages = [];
        const addActor = (name) => {
            const clean = name.trim();
            if (clean && !actors.includes(clean)) actors.push(clean);
        };
        for (const line of lines.slice(1)) {
            const p = line.match(/^(?:participant|actor)\s+([^\s]+)(?:\s+as\s+(.+))?$/i);
            if (p) {
                addActor(p[1]);
                continue;
            }
            const m = line.match(/^([^\s:-]+)\s*(-->>|->>|-->|->)\s*([^\s:]+)\s*:\s*(.*)$/);
            if (m) {
                addActor(m[1]);
                addActor(m[3]);
                messages.push({ from: m[1], arrow: m[2], to: m[3], text: m[4] });
            }
        }
        const colW = 175;
        const width = Math.max(460, actors.length * colW + 80);
        const height = Math.max(240, 120 + messages.length * 48);
        svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
        const topY = 24;
        const botY = height - 24;
        actors.forEach((actor, i) => {
            const x = 60 + i * colW + 65;
            svg.appendChild(createSvgEl('line', { x1: x, y1: topY + 34, x2: x, y2: botY, stroke: '#475569', 'stroke-dasharray': '5 5', 'stroke-width': 1.5 }));
            svg.appendChild(createSvgEl('rect', { x: x - 62, y: topY, width: 124, height: 34, rx: 7, fill: nodeFill, stroke: nodeStroke, 'stroke-width': 1.6 }));
            svg.appendChild(createSvgEl('text', { x, y: topY + 21, fill: textFill, 'font-size': 13, 'font-weight': 600, 'text-anchor': 'middle' }, actor));
        });
        messages.forEach((msg, idx) => {
            const x1 = 60 + actors.indexOf(msg.from) * colW + 65;
            const x2 = 60 + actors.indexOf(msg.to) * colW + 65;
            const y = 92 + idx * 46;
            const dashed = msg.arrow.startsWith('--') ? '5 4' : null;
            svg.appendChild(createSvgEl('line', {
                x1,
                y1: y,
                x2,
                y2: y,
                stroke: edgeColor,
                'stroke-width': 1.8,
                'stroke-dasharray': dashed,
                'marker-end': 'url(#lc-arrow)',
            }));
            svg.appendChild(createSvgEl('text', { x: (x1 + x2) / 2, y: y - 7, fill: mutedFill, 'font-size': 12, 'text-anchor': 'middle' }, msg.text));
        });
        return svg;
    }

    const dirMatch = header.match(/^(?:flowchart|graph|statediagram(?:-v2)?)\s+(lr|rl|td|tb|bt)/i);
    const horizontal = dirMatch ? ['lr', 'rl'].includes(dirMatch[1].toLowerCase()) : false;
    const nodes = new Map();
    const edges = [];

    const parseNodeToken = (rawToken) => {
        const t = rawToken.trim().replace(/:::[^\s]+$/, '');
        const shapeMatchers = [
            { shape: 'circle', re: /^([A-Za-z0-9_.-]+)\(\((.+)\)\)$/ },
            { shape: 'stadium', re: /^([A-Za-z0-9_.-]+)\(\[(.+)\]\)$/ },
            { shape: 'diamond', re: /^([A-Za-z0-9_.-]+)\{(.+)\}$/ },
            { shape: 'round', re: /^([A-Za-z0-9_.-]+)\((.+)\)$/ },
            { shape: 'rect', re: /^([A-Za-z0-9_.-]+)\[(.+)\]$/ },
        ];
        for (const sm of shapeMatchers) {
            const m = t.match(sm.re);
            if (m) {
                const id = m[1];
                const label = m[2].replace(/^["']|["']$/g, '');
                if (!nodes.has(id)) nodes.set(id, { id, label, shape: sm.shape });
                else nodes.get(id).label = label;
                return id;
            }
        }
        const id = t.replace(/[^A-Za-z0-9_.-]/g, '') || t;
        if (id && !nodes.has(id)) nodes.set(id, { id, label: id, shape: 'rect' });
        return id;
    };

    for (const line of lines.slice(1)) {
        if (/^(?:subgraph|end|style|classDef|class|linkStyle|direction)\b/i.test(line)) continue;
        const cleanLine = line.replace(/;\s*$/, '');
        const edgeMatch = cleanLine.match(/^(.+?)\s*(?:(-->|<-->|---|-\.->|==>)\|([^|]+)\||--\s+([^->]+?)\s+(-->|---)|(-->|<-->|---|-\.->|==>))\s*(.+)$/);
        if (edgeMatch) {
            const fromId = parseNodeToken(edgeMatch[1]);
            const toId = parseNodeToken(edgeMatch[7]);
            const label = (edgeMatch[3] || edgeMatch[4] || '').trim();
            const dashed = Boolean((edgeMatch[2] || edgeMatch[6] || '').includes('-.'));
            if (fromId && toId) edges.push({ from: fromId, to: toId, label, dashed });
        } else {
            parseNodeToken(cleanLine);
        }
    }

    const nodeArr = Array.from(nodes.values());
    if (!nodeArr.length) {
        svg.setAttribute('viewBox', '0 0 460 120');
        svg.appendChild(createSvgEl('text', { x: 230, y: 65, fill: textFill, 'font-size': 14, 'text-anchor': 'middle' }, 'Empty Mermaid diagram'));
        return svg;
    }

    const inDeg = new Map(nodeArr.map((n) => [n.id, 0]));
    edges.forEach((e) => inDeg.set(e.to, (inDeg.get(e.to) || 0) + 1));
    const levelMap = new Map();
    const queue = nodeArr.filter((n) => (inDeg.get(n.id) || 0) === 0).map((n) => n.id);
    if (!queue.length) queue.push(nodeArr[0].id);
    queue.forEach((id) => levelMap.set(id, 0));

    let qi = 0;
    while (qi < queue.length) {
        const cur = queue[qi++];
        const curLvl = levelMap.get(cur) || 0;
        for (const e of edges) {
            if (e.from !== cur) continue;
            if (!levelMap.has(e.to)) {
                levelMap.set(e.to, curLvl + 1);
                queue.push(e.to);
            }
        }
    }
    nodeArr.forEach((n, idx) => {
        if (!levelMap.has(n.id)) levelMap.set(n.id, Math.floor(idx / 3));
    });

    const groups = new Map();
    nodeArr.forEach((n) => {
        const lvl = levelMap.get(n.id) || 0;
        if (!groups.has(lvl)) groups.set(lvl, []);
        groups.get(lvl).push(n);
    });

    const nodeW = 156;
    const nodeH = 46;
    const gapX = 54;
    const gapY = 58;
    const maxPerRank = Math.max(1, ...Array.from(groups.values()).map((g) => g.length));
    const ranks = Math.max(1, groups.size);
    const totalW = horizontal ? ranks * (nodeW + gapX) + 80 : maxPerRank * (nodeW + gapX) + 80;
    const totalH = horizontal ? maxPerRank * (nodeH + gapY) + 80 : ranks * (nodeH + gapY) + 80;
    svg.setAttribute('viewBox', `0 0 ${totalW} ${totalH}`);

    const pos = new Map();
    Array.from(groups.keys())
        .sort((a, b) => a - b)
        .forEach((lvl, rIdx) => {
            const grp = groups.get(lvl);
            grp.forEach((node, idx) => {
                const span = grp.length;
                if (horizontal) {
                    const x = 40 + rIdx * (nodeW + gapX) + nodeW / 2;
                    const offset = (totalH - span * (nodeH + gapY)) / 2;
                    const y = offset + idx * (nodeH + gapY) + (nodeH + gapY) / 2;
                    pos.set(node.id, { x, y });
                } else {
                    const offset = (totalW - span * (nodeW + gapX)) / 2;
                    const x = offset + idx * (nodeW + gapX) + (nodeW + gapX) / 2;
                    const y = 40 + rIdx * (nodeH + gapY) + nodeH / 2;
                    pos.set(node.id, { x, y });
                }
            });
        });

    edges.forEach((e) => {
        const a = pos.get(e.from);
        const b = pos.get(e.to);
        if (!a || !b) return;
        const x1 = horizontal ? a.x + nodeW / 2 : a.x;
        const y1 = horizontal ? a.y : a.y + nodeH / 2;
        const x2 = horizontal ? b.x - nodeW / 2 - 3 : b.x;
        const y2 = horizontal ? b.y : b.y - nodeH / 2 - 3;
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        const d = horizontal ? `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}` : `M ${x1} ${y1} C ${x1} ${my}, ${x2} ${my}, ${x2} ${y2}`;
        svg.appendChild(createSvgEl('path', {
            d,
            fill: 'none',
            stroke: edgeColor,
            'stroke-width': 1.8,
            'stroke-dasharray': e.dashed ? '5 4' : null,
            'marker-end': 'url(#lc-arrow)',
        }));
        if (e.label) {
            svg.appendChild(createSvgEl('rect', { x: mx - 42, y: my - 10, width: 84, height: 18, rx: 4, fill: '#0f172a', stroke: '#334155', 'stroke-width': 1 }));
            svg.appendChild(createSvgEl('text', { x: mx, y: my + 3, fill: mutedFill, 'font-size': 11, 'text-anchor': 'middle' }, e.label.slice(0, 20)));
        }
    });

    nodeArr.forEach((node) => {
        const p = pos.get(node.id);
        if (!p) return;
        if (node.shape === 'diamond') {
            const hw = nodeW / 2;
            const hh = nodeH / 2 + 4;
            svg.appendChild(createSvgEl('polygon', {
                points: `${p.x},${p.y - hh} ${p.x + hw},${p.y} ${p.x},${p.y + hh} ${p.x - hw},${p.y}`,
                fill: nodeFill,
                stroke: '#f59e0b',
                'stroke-width': 1.8,
            }));
        } else if (node.shape === 'circle') {
            svg.appendChild(createSvgEl('circle', { cx: p.x, cy: p.y, r: 30, fill: nodeFill, stroke: '#10b981', 'stroke-width': 1.8 }));
        } else {
            const rx = node.shape === 'stadium' ? 23 : node.shape === 'round' ? 12 : 6;
            svg.appendChild(createSvgEl('rect', {
                x: p.x - nodeW / 2,
                y: p.y - nodeH / 2,
                width: nodeW,
                height: nodeH,
                rx,
                fill: nodeFill,
                stroke: nodeStroke,
                'stroke-width': 1.8,
            }));
        }
        const shortLabel = node.label.length > 22 ? `${node.label.slice(0, 20)}…` : node.label;
        svg.appendChild(createSvgEl('text', { x: p.x, y: p.y + 4, fill: textFill, 'font-size': 12.5, 'font-weight': 600, 'text-anchor': 'middle' }, shortLabel));
    });

    return svg;
}

function renderExcalidrawToSvg(source) {
    const svg = createSvgEl('svg', { class: 'diagram-svg-surface' });
    let data;
    try {
        data = JSON.parse(source);
    } catch (_) {
        svg.setAttribute('viewBox', '0 0 460 120');
        svg.appendChild(createSvgEl('text', { x: 230, y: 65, fill: '#f87171', 'font-size': 14, 'text-anchor': 'middle' }, 'Invalid Excalidraw JSON'));
        return svg;
    }

    const els = (data.elements || []).filter((el) => el && !el.isDeleted);
    if (!els.length) {
        svg.setAttribute('viewBox', '0 0 460 120');
        svg.appendChild(createSvgEl('text', { x: 230, y: 65, fill: '#cbd5e1', 'font-size': 14, 'text-anchor': 'middle' }, 'Empty Excalidraw scene'));
        return svg;
    }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const el of els) {
        const x = el.x || 0;
        const y = el.y || 0;
        const w = el.width || 0;
        const h = el.height || 0;
        minX = Math.min(minX, x, x + w);
        minY = Math.min(minY, y, y + h);
        maxX = Math.max(maxX, x, x + w);
        maxY = Math.max(maxY, y, y + h);
    }
    const pad = 36;
    const vbW = Math.max(200, maxX - minX + pad * 2);
    const vbH = Math.max(150, maxY - minY + pad * 2);
    svg.setAttribute('viewBox', `${minX - pad} ${minY - pad} ${vbW} ${vbH}`);
    attachSvgArrowDefs(svg, '#94a3b8');

    for (const el of els) {
        const stroke = el.strokeColor && el.strokeColor !== 'transparent' ? el.strokeColor : '#e2e8f0';
        const fill = el.backgroundColor && el.backgroundColor !== 'transparent' ? el.backgroundColor : 'none';
        const sw = el.strokeWidth || 2;
        if (el.type === 'rectangle') {
            svg.appendChild(createSvgEl('rect', { x: el.x, y: el.y, width: el.width, height: el.height, rx: el.roundness ? 10 : 2, fill, stroke, 'stroke-width': sw }));
        } else if (el.type === 'ellipse') {
            svg.appendChild(createSvgEl('ellipse', { cx: el.x + el.width / 2, cy: el.y + el.height / 2, rx: Math.abs(el.width / 2), ry: Math.abs(el.height / 2), fill, stroke, 'stroke-width': sw }));
        } else if (el.type === 'diamond') {
            const cx = el.x + el.width / 2;
            const cy = el.y + el.height / 2;
            svg.appendChild(createSvgEl('polygon', { points: `${cx},${el.y} ${el.x + el.width},${cy} ${cx},${el.y + el.height} ${el.x},${cy}`, fill, stroke, 'stroke-width': sw }));
        } else if ((el.type === 'line' || el.type === 'arrow' || el.type === 'freedraw') && Array.isArray(el.points) && el.points.length) {
            const pts = el.points.map(([px, py]) => `${el.x + px},${el.y + py}`).join(' ');
            svg.appendChild(createSvgEl('polyline', {
                points: pts,
                fill: 'none',
                stroke,
                'stroke-width': sw,
                'marker-end': el.type === 'arrow' ? 'url(#lc-arrow)' : null,
            }));
        } else if (el.type === 'text' && el.text) {
            const lines = String(el.text).split(/\r?\n/);
            const fs = el.fontSize || 16;
            lines.forEach((line, idx) => {
                svg.appendChild(createSvgEl('text', {
                    x: el.x + (el.textAlign === 'center' ? (el.width || 0) / 2 : 0),
                    y: el.y + fs * (idx + 0.9),
                    fill: stroke,
                    'font-size': fs,
                    'text-anchor': el.textAlign === 'center' ? 'middle' : 'start',
                }, line));
            });
        }
    }
    return svg;
}

function stripXmlHtmlLabel(raw) {
    if (!raw) return '';
    try {
        const doc = new DOMParser().parseFromString(String(raw), 'text/html');
        return (doc.body?.textContent || '').trim();
    } catch (_) {
        return String(raw).replace(/<[^>]+>/g, ' ').trim();
    }
}

function renderDrawioToSvg(source) {
    const svg = createSvgEl('svg', { class: 'diagram-svg-surface' });
    let xml;
    try {
        xml = new DOMParser().parseFromString(source, 'text/xml');
    } catch (_) {
        svg.setAttribute('viewBox', '0 0 460 120');
        svg.appendChild(createSvgEl('text', { x: 230, y: 65, fill: '#f87171', 'font-size': 14, 'text-anchor': 'middle' }, 'Invalid Draw.io XML'));
        return svg;
    }

    const cells = Array.from(xml.querySelectorAll('mxCell'));
    const vertices = new Map();
    const edges = [];

    for (const cell of cells) {
        const id = cell.getAttribute('id');
        const geom = cell.querySelector('mxGeometry');
        if (cell.getAttribute('vertex') === '1' && geom) {
            const x = parseFloat(geom.getAttribute('x') || '0');
            const y = parseFloat(geom.getAttribute('y') || '0');
            const w = parseFloat(geom.getAttribute('width') || '120');
            const h = parseFloat(geom.getAttribute('height') || '50');
            const styleStr = cell.getAttribute('style') || '';
            const label = stripXmlHtmlLabel(cell.getAttribute('value') || '');
            vertices.set(id, { id, x, y, w, h, label, styleStr, parent: cell.getAttribute('parent') });
        } else if (cell.getAttribute('edge') === '1') {
            edges.push({
                source: cell.getAttribute('source'),
                target: cell.getAttribute('target'),
                label: stripXmlHtmlLabel(cell.getAttribute('value') || ''),
            });
        }
    }

    if (!vertices.size) {
        svg.setAttribute('viewBox', '0 0 460 120');
        svg.appendChild(createSvgEl('text', { x: 230, y: 65, fill: '#cbd5e1', 'font-size': 14, 'text-anchor': 'middle' }, 'Compressed or empty Draw.io diagram'));
        return svg;
    }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const v of vertices.values()) {
        minX = Math.min(minX, v.x);
        minY = Math.min(minY, v.y);
        maxX = Math.max(maxX, v.x + v.w);
        maxY = Math.max(maxY, v.y + v.h);
    }
    const pad = 36;
    svg.setAttribute('viewBox', `${minX - pad} ${minY - pad} ${Math.max(200, maxX - minX + pad * 2)} ${Math.max(150, maxY - minY + pad * 2)}`);
    attachSvgArrowDefs(svg, '#94a3b8');

    for (const e of edges) {
        const a = vertices.get(e.source);
        const b = vertices.get(e.target);
        if (!a || !b) continue;
        const x1 = a.x + a.w / 2;
        const y1 = a.y + a.h / 2;
        const x2 = b.x + b.w / 2;
        const y2 = b.y + b.h / 2;
        svg.appendChild(createSvgEl('line', { x1, y1, x2, y2, stroke: '#94a3b8', 'stroke-width': 1.8, 'marker-end': 'url(#lc-arrow)' }));
        if (e.label) {
            svg.appendChild(createSvgEl('text', { x: (x1 + x2) / 2, y: (y1 + y2) / 2 - 6, fill: '#cbd5e1', 'font-size': 11, 'text-anchor': 'middle' }, e.label));
        }
    }

    for (const v of vertices.values()) {
        const isEllipse = v.styleStr.includes('ellipse');
        const fillMatch = v.styleStr.match(/fillColor=(#[0-9a-fA-F]{3,8})/);
        const strokeMatch = v.styleStr.match(/strokeColor=(#[0-9a-fA-F]{3,8})/);
        const fill = fillMatch ? fillMatch[1] : '#1e293b';
        const stroke = strokeMatch ? strokeMatch[1] : '#818cf8';
        if (isEllipse) {
            svg.appendChild(createSvgEl('ellipse', { cx: v.x + v.w / 2, cy: v.y + v.h / 2, rx: v.w / 2, ry: v.h / 2, fill, stroke, 'stroke-width': 1.8 }));
        } else {
            svg.appendChild(createSvgEl('rect', { x: v.x, y: v.y, width: v.w, height: v.h, rx: v.styleStr.includes('rounded=1') ? 8 : 2, fill, stroke, 'stroke-width': 1.8 }));
        }
        if (v.label) {
            svg.appendChild(createSvgEl('text', { x: v.x + v.w / 2, y: v.y + v.h / 2 + 4, fill: '#f8fafc', 'font-size': 12.5, 'text-anchor': 'middle' }, v.label.slice(0, 36)));
        }
    }
    return svg;
}

function renderInlineMarkdown(escaped) {
    return escaped
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*]+)\*/g, '<em>$1</em>')
        .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" data-external-url="$2">$1</a>');
}

function renderMarkdownToHtml(source) {
    const codeBlocks = [];
    const safeSrc = String(source || '').replace(/```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g, (_, lang, code) => {
        const idx = codeBlocks.length;
        codeBlocks.push(`<pre><code>${escapeHtml(code.replace(/\n$/, ''))}</code></pre>`);
        return `\n@@CODEBLOCK_${idx}@@\n`;
    });

    const lines = safeSrc.split(/\r?\n/);
    const out = [];
    let listTag = null;
    const closeList = () => {
        if (listTag) {
            out.push(`</${listTag}>`);
            listTag = null;
        }
    };

    for (let i = 0; i < lines.length; i++) {
        const raw = lines[i];
        const trimmed = raw.trim();

        const cb = trimmed.match(/^@@CODEBLOCK_(\d+)@@$/);
        if (cb) {
            closeList();
            out.push(codeBlocks[Number(cb[1])]);
            continue;
        }
        if (!trimmed) {
            closeList();
            continue;
        }
        if (/^---+$|^\*\*\*+$/.test(trimmed)) {
            closeList();
            out.push('<hr>');
            continue;
        }
        const h = trimmed.match(/^(#{1,4})\s+(.+)$/);
        if (h) {
            closeList();
            const lvl = h[1].length;
            out.push(`<h${lvl}>${renderInlineMarkdown(escapeHtml(h[2]))}</h${lvl}>`);
            continue;
        }
        if (trimmed.startsWith('> ')) {
            closeList();
            out.push(`<blockquote>${renderInlineMarkdown(escapeHtml(trimmed.slice(2)))}</blockquote>`);
            continue;
        }
        const ul = trimmed.match(/^[-*+]\s+(.+)$/);
        if (ul) {
            if (listTag !== 'ul') {
                closeList();
                listTag = 'ul';
                out.push('<ul>');
            }
            out.push(`<li>${renderInlineMarkdown(escapeHtml(ul[1]))}</li>`);
            continue;
        }
        const ol = trimmed.match(/^\d+\.\s+(.+)$/);
        if (ol) {
            if (listTag !== 'ol') {
                closeList();
                listTag = 'ol';
                out.push('<ol>');
            }
            out.push(`<li>${renderInlineMarkdown(escapeHtml(ol[1]))}</li>`);
            continue;
        }
        if (trimmed.includes('|') && i + 1 < lines.length && /^\|?[\s:|-]+\|/.test(lines[i + 1].trim())) {
            closeList();
            const parseRow = (rowStr) => rowStr.replace(/^\||\|$/g, '').split('|').map((c) => renderInlineMarkdown(escapeHtml(c.trim())));
            const headers = parseRow(trimmed);
            i += 2;
            const rows = [];
            while (i < lines.length && lines[i].trim().includes('|')) {
                rows.push(parseRow(lines[i].trim()));
                i++;
            }
            i--;
            out.push(`<table><thead><tr>${headers.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
            continue;
        }
        closeList();
        out.push(`<p>${renderInlineMarkdown(escapeHtml(trimmed))}</p>`);
    }
    closeList();
    return out.join('\n');
}

function renderVisualPreview() {
    const container = document.getElementById('preview-lines');
    if (!container || !currentStats) return;

    revokeActiveBlobUrl();
    const ext = getFileExtClientSide(currentStats.filename);
    const source = buildSnapshotFromStats(currentStats);

    container.classList.add('has-lines');
    setHidden(container, false);

    if (ext === 'md' || ext === 'markdown') {
        container.innerHTML = `<article class="md-preview">${renderMarkdownToHtml(source)}</article>`;
        return;
    }

    container.innerHTML = `
        <div class="diagram-preview-wrap">
            <div class="media-stage-toolbar">
                <div class="media-stage-controls">
                    <span class="media-badge media-badge--accent">${escapeHtml(currentStats.language || ext.toUpperCase())} Preview</span>
                    ${currentStats.preview_truncated ? '<span class="media-badge">Truncated Source</span>' : ''}
                </div>
                <div class="media-stage-controls">
                    <button type="button" class="pill-btn ${visualPreviewBg === 'checker' ? 'active' : ''}" data-diag-bg="checker">Checker</button>
                    <button type="button" class="pill-btn ${visualPreviewBg === 'dark' ? 'active' : ''}" data-diag-bg="dark">Dark</button>
                    <button type="button" class="pill-btn ${visualPreviewBg === 'light' ? 'active' : ''}" data-diag-bg="light">Light</button>
                    <button type="button" class="pill-btn" data-diag-source="1">View Source</button>
                </div>
            </div>
            <div id="diagram-canvas-el" class="diagram-canvas media-stage--${visualPreviewBg}"></div>
        </div>
    `;

    const canvas = document.getElementById('diagram-canvas-el');
    if (canvas) {
        if (ext === 'svg') {
            const blob = new Blob([source], { type: 'image/svg+xml' });
            activeBlobUrl = URL.createObjectURL(blob);
            const img = document.createElement('img');
            img.className = 'diagram-svg-surface';
            img.alt = currentStats.filename || 'SVG Diagram';
            img.src = activeBlobUrl;
            canvas.appendChild(img);
        } else if (ext === 'mmd' || ext === 'mermaid') {
            canvas.appendChild(renderMermaidToSvg(source));
        } else if (ext === 'excalidraw') {
            canvas.appendChild(renderExcalidrawToSvg(source));
        } else if (ext === 'drawio') {
            canvas.appendChild(renderDrawioToSvg(source));
        }
    }

    container.querySelectorAll('[data-diag-bg]').forEach((btn) => {
        btn.addEventListener('click', () => {
            visualPreviewBg = btn.dataset.diagBg;
            renderVisualPreview();
        });
    });
    container.querySelector('[data-diag-source]')?.addEventListener('click', toggleVisualPreview);
}

