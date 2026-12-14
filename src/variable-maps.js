import { state } from './state.js';
import { byId, on } from './dom.js';
import { renderVariables } from './variables.js';

// CONFIG is a runtime global provided by public/config.js.

// CONFIG.variable_maps: named sets of preset variables, scoped to all
// projects ('global'), one project ('project') or a group path ('group').

export function initVariableMaps() {
    on('variableMapSelect', 'change', handleVariableMapSelection);
}

export function getApplicableVariableMaps(project) {
    if (!CONFIG.variable_maps) return [];

    return CONFIG.variable_maps.filter(map => {
        if (map.scope === 'global') return true;
        if (map.scope === 'project') return project.id.toString() === map.scope_detail.toString();
        if (map.scope === 'group') {
            return project.path_with_namespace &&
                   project.path_with_namespace.toLowerCase().includes(map.scope_detail.toLowerCase());
        }
        return false;
    });
}

export function hasApplicableVariableMaps(project) {
    return getApplicableVariableMaps(project).length > 0;
}

export function populateVariableMapDropdown() {
    const selector = byId('variableMapSelector');
    const select = byId('variableMapSelect');

    if (!state.variableMaps || state.variableMaps.length === 0) {
        selector.style.display = 'none';
        return;
    }

    selector.style.display = 'block';
    select.innerHTML = '<option value="">Select a configuration...</option>';

    state.variableMaps.forEach((map, index) => {
        const option = document.createElement('option');
        option.value = index;
        option.textContent = map.label;
        select.appendChild(option);
    });
}

function handleVariableMapSelection(event) {
    const selectedIndex = event.target.value;

    if (selectedIndex === '') {
        state.variables = {};
        state.currentVariableMap = null;
        renderVariables();
        return;
    }

    const selectedMap = state.variableMaps[selectedIndex];
    state.currentVariableMap = selectedMap;
    state.variables = {};

    Object.entries(selectedMap.variables).forEach(([key, value]) => {
        state.variables[key] = Array.isArray(value) ? value[0] : value;
    });

    renderVariables();
}
