import { byId, on } from './dom.js';
import { exportData, importData } from './storage.js';

// "Migrate storage": paste the JSON exported from another copy of the page
// (e.g. localhost:8080) and merge it into this origin's stored data. Exports
// from older versions (flat key/value pairs) are accepted too. The page
// reloads afterwards so every module re-reads it.
// "Export storage" produces that JSON. The token and its obfuscation key are
// never exported: the obfuscation is reversible, so the file would leak the PAT.
function exportStorage() {
    const blob = new Blob([JSON.stringify(exportData(), null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'no-server-gitlab-tools-storage.json';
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

    const count = importData(data);
    if (count === 0) {
        showMessage('Nothing to import: no saved variables, recent projects or settings found.', 'error');
        return;
    }

    showMessage(`Imported ${count} item(s). Reloading...`, 'success');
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
