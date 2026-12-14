import $ from 'jquery';
import { refreshJson } from './tools-json.js';
import { refreshBase64 } from './tools-base64.js';
import { refreshCert } from './tools-cert.js';

export function switchTab(tabName) {
    document.querySelectorAll('.tabular.menu .item').forEach(item => {
        item.classList.toggle('active', item.dataset.tab === tabName);
    });
    document.querySelectorAll('.ui.tab').forEach(pane => {
        pane.classList.toggle('active', pane.dataset.tab === tabName);
    });
    // CodeMirror miscalculates size when initialized in a hidden tab; refresh on show.
    if (tabName === 'json') refreshJson();
    if (tabName === 'base64') refreshBase64();
    if (tabName === 'cert') refreshCert();
}

// The Pipeline and Project Info tabs need a signed-in user.
export function setApiTabsEnabled(enabled) {
    ['pipelineTab', 'infoTab'].forEach(id => {
        document.getElementById(id).classList.toggle('disabled', !enabled);
    });
}

export function initTabs() {
    document.querySelectorAll('.tabular.menu .item').forEach(item => {
        item.addEventListener('click', () => {
            if (!item.classList.contains('disabled')) switchTab(item.dataset.tab);
        });
    });

    $('.ui.checkbox').checkbox();
}
