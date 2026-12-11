import CodeMirror from 'codemirror';

// Shared CodeMirror factory. The dark theme and line wrapping are common to all
// three editors (JSON, Base64, certificate); callers pass the rest. The modes
// and addons are registered as side effects in vendor.js.
export function createEditor(textarea, opts = {}) {
    return CodeMirror.fromTextArea(textarea, {
        theme: 'material-darker',
        lineWrapping: true,
        ...opts
    });
}
