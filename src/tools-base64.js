import { Base64 } from 'js-base64';
import { createEditor } from './editors.js';
import { byId, on, copyToClipboard } from './dom.js';

let base64Editor = null;

export function initBase64() {
    const textarea = byId('base64Input');
    if (textarea) {
        base64Editor = createEditor(textarea, { mode: null, lineNumbers: false });
        base64Editor.on('change', clearBase64ErrorState);
    }

    on('base64EncodeButton', 'click', () => transformBase64('encode'));
    on('base64DecodeButton', 'click', () => transformBase64('decode'));
    on('base64CopyButton', 'click', copyBase64);
    on('base64ClearButton', 'click', clearBase64);
}

export function refreshBase64() {
    if (base64Editor) base64Editor.refresh();
}

function clearBase64ErrorState() {
    byId('base64Error').style.display = 'none';
    if (base64Editor) base64Editor.getWrapperElement().classList.remove('has-error');
}

function transformBase64(mode) {
    if (!base64Editor) return;
    const text = base64Editor.getValue();

    if (!text) { clearBase64ErrorState(); return; }

    try {
        base64Editor.setValue(mode === 'encode' ? Base64.encode(text) : Base64.decode(text.trim()));
        clearBase64ErrorState();
    } catch (e) {
        const errorEl = byId('base64Error');
        errorEl.textContent = `Failed to ${mode}: ${e.message}`;
        errorEl.style.display = 'block';
        base64Editor.getWrapperElement().classList.add('has-error');
    }
}

function copyBase64() {
    copyToClipboard(byId('base64CopyButton'), base64Editor ? base64Editor.getValue() : '');
}

function clearBase64() {
    if (!base64Editor) return;
    base64Editor.setValue('');
    clearBase64ErrorState();
}
