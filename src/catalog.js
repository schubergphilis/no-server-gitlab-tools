import { state } from './state.js';
import { byId, on } from './dom.js';
import { renderVariables } from './variables.js';

// CONFIG is a runtime global provided by public/config.js.

// Variable catalog (CONFIG.variable_catalog): the "Browse variables" modal
// for picking a known variable, with description and default value.

let selectedCatalogKey = null;

export function initCatalog() {
    on('browseCatalogButton', 'click', openCatalog);
    on('catalogFilter', 'input', renderCatalogList);
    on('catalogAddButton', 'click', addSelectedCatalogVariable);
}

export function renderCatalogButton() {
    const hasCatalog = CONFIG.variable_catalog && Object.keys(CONFIG.variable_catalog).length > 0;
    byId('browseCatalogButton').style.display = hasCatalog ? '' : 'none';
}

function openCatalog() {
    selectedCatalogKey = null;
    byId('catalogFilter').value = '';
    renderCatalogList();
    window.$('#catalogModal').modal({ autofocus: false }).modal('show');
}

function renderCatalogList() {
    const list = byId('catalogList');
    const filter = byId('catalogFilter').value.trim().toLowerCase();
    list.innerHTML = '';

    Object.entries(CONFIG.variable_catalog || {})
        .filter(([key, v]) => !filter || key.toLowerCase().includes(filter) || (v.description || '').toLowerCase().includes(filter))
        .forEach(([key, v]) => {
            const item = document.createElement('div');
            item.className = 'catalog-item' + (key === selectedCatalogKey ? ' selected' : '');
            const name = document.createElement('div');
            name.className = 'catalog-item-name';
            name.textContent = key;
            if (v.default) {
                const def = document.createElement('span');
                def.className = 'catalog-item-default';
                def.textContent = `default: ${v.default}`;
                name.appendChild(def);
            }
            const desc = document.createElement('div');
            desc.className = 'catalog-item-desc';
            desc.textContent = v.description || '';
            item.append(name, desc);
            item.addEventListener('click', () => {
                selectedCatalogKey = key;
                byId('catalogAddButton').classList.remove('disabled');
                renderCatalogList();
            });
            item.addEventListener('dblclick', addSelectedCatalogVariable);
            list.appendChild(item);
        });

    if (!list.children.length) {
        list.innerHTML = '<p class="catalog-empty">No variables match.</p>';
    }
}

function addSelectedCatalogVariable() {
    const entry = selectedCatalogKey && CONFIG.variable_catalog[selectedCatalogKey];
    if (!entry) return;
    if (Array.isArray(entry.values) && entry.values.length) {
        state.variableOptions[selectedCatalogKey] = entry.values;
    } else {
        delete state.variableOptions[selectedCatalogKey];
    }
    state.variables[selectedCatalogKey] = entry.default ?? (entry.values ? entry.values[0] : '');
    window.$('#catalogModal').modal('hide');
    renderVariables();
}
