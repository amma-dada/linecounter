'use strict';

const STORAGE_KEYS = {
    prefs: 'linecounter_prefs_v1',
    recentFiles: 'linecounter_recent_files_v1',
    recentFolders: 'linecounter_recent_folders_v1',
};

const LANG_COLORS = {
    Rust: '#dea584',
    TypeScript: '#3178c6',
    TSX: '#3178c6',
    JavaScript: '#f1e05a',
    JSX: '#f1e05a',
    Python: '#3572a5',
    HTML: '#e34c26',
    CSS: '#563d7c',
    SCSS: '#c6538c',
    Less: '#1d365d',
    JSON: '#292929',
    YAML: '#cb171e',
    TOML: '#9c4221',
    Markdown: '#083fa1',
    C: '#555555',
    'C/C++ Header': '#6b7280',
    'C++': '#f34b7d',
    'C#': '#178600',
    Java: '#b07219',
    Go: '#00add8',
    Swift: '#f05138',
    Kotlin: '#a97bff',
    PHP: '#4f5d95',
    Ruby: '#701516',
    Shell: '#89e051',
    PowerShell: '#012456',
    SQL: '#e38c00',
    Lua: '#000080',
    XML: '#0060ac',
    SVG: '#ff9900',
    Vue: '#41b883',
    Svelte: '#ff3e00',
    Dart: '#00b4ab',
    Zig: '#ec915c',
    Nim: '#ffe953',
    Dockerfile: '#384d54',
    Makefile: '#427819',
    CMake: '#da3434',
    Config: '#64748b',
    'Plain Text': '#94a3b8',
};

let currentPath = null;
let currentFile = null;
let currentStats = null;
let activeLineFilter = 'all';
let searchQuery = '';
let isWrapped = false;
let codeFontSizePx = 13.6;

let batchResults = [];
let batchDisplayLimit = 300;
let currentBatchDir = null;
let currentBatchPaths = null;
let currentBatchSummary = null;
let activeLangFilter = null;
let activeExtFilter = null;
let batchSearchQuery = '';
let currentSortColumn = null;
let currentSortAsc = true;

let isEditorMode = false;
let isFileDirty = false;
let originalFileSnapshot = '';
let editorDebounceTimer = null;
let currentTheme = 'obsidian';
let activeBlobUrl = null;
let audioVizCleanup = null;
let isVisualPreview = false;
let visualPreviewBg = 'dark';
let mediaStageBg = 'checker';
let mediaZoom = 1;
let activeBinarySubtab = 'preview';
let currentBinaryInfo = null;

let findMatches = [];
let currentFindIndex = -1;
let findWidgetTerm = '';
let findCaseSensitive = false;
let findUseRegex = false;
let currentEmptyLineIndex = -1;

let fileWatchTimer = null;
let lastWatchedStamp = null;

let renderedLineCount = 0;
let filteredLinesCache = [];
let searchDebounceTimer = null;
let sentinelObserver = null;
let toastTimer = null;
let lastDropKey = '';
let lastDropTime = 0;
let windowDragDepth = 0;

const RENDER_CHUNK = 250;
const batchCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });


function setHidden(el, hidden) {
    if (!el) return;
    el.classList.toggle('is-hidden', Boolean(hidden));
}

function getLangColor(lang) {
    if (LANG_COLORS[lang]) return LANG_COLORS[lang];
    let hash = 0;
    const str = String(lang || 'Text');
    for (let i = 0; i < str.length; i++) {
        hash = str.charCodeAt(i) + ((hash << 5) - hash);
    }
    const hue = Math.abs(hash) % 360;
    return `hsl(${hue}, 65%, 56%)`;
}


function getCustomIgnoresList() {
    const raw = document.getElementById('batch-ignore-input')?.value || '';
    return raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
}


const THEME_ORDER = ['obsidian', 'light', 'dark', 'system'];

const THEMES = {
    obsidian: { label: 'Obsidian', scheme: 'dark' },
    light: { label: 'Light', scheme: 'light' },
    dark: { label: 'Dark', scheme: 'dark' },
    system: { label: 'System', scheme: 'light dark' },
};

const DEFAULT_IGNORED_FOLDERS = [
    '.git',
    '.svn',
    '.hg',
    'node_modules',
    'target',
    'build',
    'dist',
    '.next',
    '.nuxt',
    '.venv',
    'venv',
    '__pycache__',
    '.mypy_cache',
    '.pytest_cache',
    '.idea',
    '.vscode',
    '.tox',
    '.cache',
];

let ignoredFolders = DEFAULT_IGNORED_FOLDERS.slice();

const prefersDarkMedia = window.matchMedia('(prefers-color-scheme: dark)');


function getPathBasename(p) {
    const parts = String(p || '').split(/[\\/]/).filter(Boolean);
    return parts.length ? parts[parts.length - 1] : p;
}


function showToast(msg) {
    const t = document.getElementById('toast');
    const m = document.getElementById('toast-msg');
    if (!t || !m) return;
    m.innerText = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2500);
}


function escapeHtml(s) {
    return String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeRegex(s) {
    return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

