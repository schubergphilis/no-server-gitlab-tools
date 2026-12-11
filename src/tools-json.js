import { createEditor } from './editors.js';
import { byId, on, copyToClipboard } from './dom.js';

let jsonEditor = null;
let jsonErrorLineHandle = null;

export function initJson() {
    const textarea = byId('jsonInput');
    if (textarea) {
        jsonEditor = createEditor(textarea, {
            mode: { name: 'javascript', json: true },
            lineNumbers: true,
            tabSize: 2,
            indentUnit: 2,
            matchBrackets: true,
            autoCloseBrackets: true
        });
        jsonEditor.on('change', clearJsonErrorState);
    }

    on('jsonFormatButton', 'click', () => transformJson(o => JSON.stringify(o, null, 2)));
    on('jsonMinifyButton', 'click', () => transformJson(o => JSON.stringify(o)));
    on('jsonStringifyButton', 'click', stringifyJson);
    on('jsonCopyButton', 'click', copyJson);
    on('jsonClearButton', 'click', clearJson);
}

// CodeMirror miscalculates size when initialized in a hidden tab; refresh on show.
export function refreshJson() {
    if (jsonEditor) jsonEditor.refresh();
}

function clearJsonErrorState() {
    byId('jsonError').style.display = 'none';
    jsonEditor.getWrapperElement().classList.remove('has-error');
    if (jsonErrorLineHandle) {
        jsonEditor.removeLineClass(jsonErrorLineHandle, 'background', 'cm-error-line');
        jsonErrorLineHandle = null;
    }
}

function transformJson(transform) {
    if (!jsonEditor) return;
    const raw = jsonEditor.getValue();
    if (!raw.trim()) { clearJsonErrorState(); return; }

    try {
        jsonEditor.setValue(transform(JSON.parse(raw)));
        clearJsonErrorState();
    } catch (e) {
        const loc = locateJsonError(e.message, raw);
        const where = loc ? ` at line ${loc.line}, column ${loc.column}` : '';
        const errorEl = byId('jsonError');
        errorEl.textContent = `Invalid JSON${where}: ${e.message}`;
        errorEl.style.display = 'block';
        jsonEditor.getWrapperElement().classList.add('has-error');
        if (loc) markJsonErrorLine(loc);
    }
}

// Escape the JSON document into a quoted string literal (e.g. to embed it as a
// variable value). Validates and minifies first via transformJson.
function stringifyJson() {
    transformJson(o => JSON.stringify(JSON.stringify(o)));
}

function markJsonErrorLine(loc) {
    const lineIdx = Math.max(0, loc.line - 1);
    if (jsonErrorLineHandle) {
        jsonEditor.removeLineClass(jsonErrorLineHandle, 'background', 'cm-error-line');
    }
    jsonErrorLineHandle = jsonEditor.addLineClass(lineIdx, 'background', 'cm-error-line');
    jsonEditor.setCursor({ line: lineIdx, ch: Math.max(0, (loc.column || 1) - 1) });
    jsonEditor.scrollIntoView({ line: lineIdx, ch: 0 }, 100);
    jsonEditor.focus();
}

// JSON.parse error messages vary by engine. Try a few patterns to extract a
// location, then convert to {line, column} based on the original text.
function locateJsonError(message, text) {
    let m = message.match(/at position (\d+)/i);
    if (m) return positionToLineCol(text, parseInt(m[1], 10));

    m = message.match(/line (\d+) column (\d+)/i);
    if (m) return { line: parseInt(m[1], 10), column: parseInt(m[2], 10) };

    return null;
}

function positionToLineCol(text, pos) {
    const before = text.slice(0, Math.min(pos, text.length));
    const lines = before.split('\n');
    return { line: lines.length, column: lines[lines.length - 1].length + 1 };
}

function copyJson() {
    copyToClipboard(byId('jsonCopyButton'), jsonEditor ? jsonEditor.getValue() : '');
}

function clearJson() {
    if (!jsonEditor) return;
    jsonEditor.setValue('');
    clearJsonErrorState();
}
