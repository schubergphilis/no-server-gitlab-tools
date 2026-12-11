import { byId, on } from './dom.js';

// "Migrate storage": paste a localStorage JSON exported from another copy of
// the page (e.g. localhost:8080) and write its keys into this origin's
// localStorage. The page reloads afterwards so every module re-reads it.
// "Export storage" produces that JSON. The token and its obfuscation key are
// never exported: the obfuscation is reversible, so the file would leak the PAT.
const NEVER_EXPORT = ['gitlab_token', 'gitlab_token_key'];

function exportStorage() {
    const data = Object.fromEntries(
        Object.entries(localStorage).filter(([key]) => !NEVER_EXPORT.includes(key))
    );
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'pipeline-ui-localstorage.json';
    link.click();
    URL.revokeObjectURL(link.href);
}

function showMessage(text, kind) {
    const el = byId('migrateMessage');
    el.className = `ui ${kind} message`;
    el.textContent = text;
    el.style.display = 'block';
}

function importStorage() {
    let data;
    try {
        data = JSON.parse(byId('migrateInput').value);
    } catch {
        showMessage('That is not valid JSON.', 'error');
        return;
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
        showMessage('Expected a JSON object of key/value pairs.', 'error');
        return;
    }

    const entries = Object.entries(data);
    if (entries.length === 0) {
        showMessage('The JSON object is empty.', 'error');
        return;
    }

    entries.forEach(([key, value]) => {
        localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    });

    showMessage(`Imported ${entries.length} item(s). Reloading...`, 'success');
    setTimeout(() => location.reload(), 800);
}

export function initMigrate() {
    on('migrateToggleButton', 'click', () => {
        const section = byId('migrateSection');
        section.style.display = section.style.display === 'none' ? 'block' : 'none';
    });
    on('migrateImportButton', 'click', importStorage);
    document.querySelectorAll('.export-storage-button')
        .forEach(button => button.addEventListener('click', exportStorage));
}
