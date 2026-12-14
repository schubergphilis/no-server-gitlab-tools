// Vibe coded. I try not to touch anything and convince Claude and Copilot to fix everything for me.
//
// Entry point. Imports the bundled vendor libs + styles, then wires each
// feature module on DOMContentLoaded. Each module owns its own event wiring
// via an init*() function; there is no single setupEventListeners anymore.
import './vendor.js';
import './styles.scss';

import { initTabs, switchTab, setApiTabsEnabled } from './ui.js';
import { initAuth, checkAuthentication } from './auth.js';
import { initMigrate } from './migrate.js';
import { initProjects } from './projects.js';
import { loadRecentProjects } from './recent-projects.js';
import { initPipeline } from './pipeline.js';
import { initJson } from './tools-json.js';
import { initBase64 } from './tools-base64.js';
import { initCert } from './tools-cert.js';

document.addEventListener('DOMContentLoaded', () => {
    initTabs();
    initAuth({
        onLogin() {
            setApiTabsEnabled(true);
            switchTab('pipeline');
            loadRecentProjects();
        },
        onLogout() {
            setApiTabsEnabled(false);
            switchTab('auth');
        },
    });
    initMigrate();
    initProjects();
    initPipeline();
    initJson();
    initBase64();
    initCert();
    checkAuthentication().catch(console.error);
});
