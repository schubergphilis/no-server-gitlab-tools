// Side-effect imports for the third-party libraries that used to be loaded from
// CDNs: their CSS, Fomantic's jQuery plugins, and the CodeMirror modes/addons.
// These register onto the shared module instances, so modules that
// `import CodeMirror from 'codemirror'` (see editors.js) get the addons too.
// jQuery itself, Base64, and forge are imported directly by the modules that
// use them; only the global-jQuery shim and the side-effect registrations live
// here.

// jQuery first — sets window.$ before Fomantic loads (see jquery-setup.js).
import './jquery-setup.js';

// Fomantic UI (CSS + the jQuery plugins, e.g. the checkbox used in auth/ui).
import 'fomantic-ui-css/semantic.min.css';
import 'fomantic-ui-css/semantic.min.js';

// CodeMirror 5 styles + the modes/addons used by the JSON/Base64/cert tabs.
import 'codemirror/lib/codemirror.css';
import 'codemirror/theme/material-darker.css';
import 'codemirror/mode/javascript/javascript.js';
import 'codemirror/addon/edit/matchbrackets.js';
import 'codemirror/addon/edit/closebrackets.js';
