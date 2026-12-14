import { state } from './state.js';
import { byId, on, escapeHtml } from './dom.js';
import { resolveOptionValue } from './option-values.js';

// CONFIG is a runtime global provided by public/config.js.

// The pipeline variable editor: the rows of state.variables, the "add
// variable" button and the CONFIG.options buttons that add preset variables.

export function initVariables() {
    on('addVariableButton', 'click', addVariable);
}

export function renderVariables() {
    const variablesList = byId('variablesList');
    variablesList.innerHTML = '';

    // Drop cicd flags for keys that no longer exist
    for (const key of state.cicdVariables) {
        if (!Object.prototype.hasOwnProperty.call(state.variables, key)) {
            state.cicdVariables.delete(key);
        }
    }

    const variableOptions = { ...state.variableOptions };
    if (state.currentVariableMap) {
        Object.entries(state.currentVariableMap.variables).forEach(([key, value]) => {
            if (Array.isArray(value)) variableOptions[key] = value;
        });
    }

    if (Object.keys(state.variables).length > 0) {
        const header = document.createElement('div');
        header.className = 'variable-row variable-row-header';
        header.innerHTML = `
            <div class="variable-key-control"><span>Variable</span></div>
            <div class="variable-value-control"><span>Value</span></div>
            <div class="variable-cicd-control">
                <span>CI/CD Var</span>
                <span class="variable-cicd-help" tabindex="0">?
                    <span class="variable-cicd-tooltip">When checked, this variable is temporarily injected as a project-level CI/CD variable before the pipeline starts, then removed automatically. Use this for variables that must be available to protected branches or masked in job logs.</span>
                </span>
            </div>
            <div class="variable-delete-control"></div>
        `;
        variablesList.appendChild(header);
    }

    Object.entries(state.variables).forEach(([key, value]) => {
        renderVariableField(key, value, variableOptions[key] || null, variablesList);
    });
}

export function renderOptionButtons() {
    const container = byId('optionButtons');
    container.innerHTML = '';
    if (!CONFIG.options) return;

    Object.values(CONFIG.options).forEach(option => {
        const button = document.createElement('button');
        button.className = 'ui small button';
        button.innerHTML = `<i class="plus icon"></i>${escapeHtml(option.button_name)}`;
        button.addEventListener('click', () => handleOptionButtonClick(button, option));
        container.appendChild(button);
    });
}

async function handleOptionButtonClick(button, option) {
    button.classList.add('loading');
    button.disabled = true;
    try {
        const resolved = await resolveOptionValue(option.value);
        if (resolved.options) {
            state.variableOptions[option.key] = resolved.options;
            state.variables[option.key] = resolved.options[0] || '';
        } else {
            delete state.variableOptions[option.key];
            state.variables[option.key] = resolved.value;
        }
        renderVariables();
    } catch (error) {
        alert(`Failed to add ${option.button_name}: ${error.message}`);
    } finally {
        button.classList.remove('loading');
        button.disabled = false;
    }
}

function renderVariableField(key, value, options, container) {
    const row = document.createElement('div');
    row.className = 'variable-row';

    let valueControl;
    if (options && options.length > 0) {
        const optionsHtml = options.map(opt =>
            `<option value="${escapeHtml(opt)}" ${opt === value ? 'selected' : ''}>${escapeHtml(opt)}</option>`
        ).join('');
        valueControl = `
            <div class="variable-value-control">
                <select class="variable-value" data-var-key="${escapeHtml(key)}">${optionsHtml}</select>
            </div>
        `;
    } else {
        valueControl = `
            <div class="variable-value-control">
                <input class="variable-value" type="text"
                       data-var-key="${escapeHtml(key)}"
                       value="${escapeHtml(value || '')}"
                       placeholder="Variable value">
            </div>
        `;
    }

    const isCicd = state.cicdVariables.has(key);
    row.innerHTML = `
        <div class="variable-key-control">
            <input class="variable-key" type="text"
                   data-original-key="${escapeHtml(key)}"
                   value="${escapeHtml(key)}"
                   placeholder="Variable name">
        </div>
        ${valueControl}
        <div class="variable-cicd-control" title="Inject as project CI/CD variable, then remove after pipeline starts">
            <input type="checkbox" class="variable-cicd-checkbox" id="cicd-${escapeHtml(key)}" data-var-key="${escapeHtml(key)}" ${isCicd ? 'checked' : ''}>
        </div>
        <div class="variable-delete-control">
            <button class="ui red icon button" data-var-key="${escapeHtml(key)}">
                <i class="trash icon"></i>
            </button>
        </div>
    `;
    container.appendChild(row);

    const valueInput = row.querySelector('.variable-value');
    valueInput.addEventListener('change', (e) => {
        state.variables[e.target.getAttribute('data-var-key')] = e.target.value;
    });
    valueInput.addEventListener('input', (e) => {
        state.variables[e.target.getAttribute('data-var-key')] = e.target.value;
    });

    const cicdCheckbox = row.querySelector('.variable-cicd-checkbox');
    cicdCheckbox.addEventListener('change', (e) => {
        const varKey = e.target.getAttribute('data-var-key');
        if (e.target.checked) {
            state.cicdVariables.add(varKey);
        } else {
            state.cicdVariables.delete(varKey);
        }
    });

    const keyInput = row.querySelector('.variable-key');
    const deleteButton = row.querySelector('button[data-var-key]');

    keyInput.addEventListener('blur', (e) => {
        const oldKey = e.target.getAttribute('data-original-key');
        const newKey = e.target.value.trim();

        if (newKey && newKey !== oldKey) {
            if (state.variables.hasOwnProperty(newKey)) {
                e.target.value = oldKey;
                return;
            }
            state.variables[newKey] = state.variables[oldKey];
            delete state.variables[oldKey];
            // Migrate cicd flag to new key name
            if (state.cicdVariables.has(oldKey)) {
                state.cicdVariables.delete(oldKey);
                state.cicdVariables.add(newKey);
            }
            e.target.setAttribute('data-original-key', newKey);
            valueInput.setAttribute('data-var-key', newKey);
            deleteButton.setAttribute('data-var-key', newKey);
            cicdCheckbox.setAttribute('data-var-key', newKey);
            cicdCheckbox.id = `cicd-${newKey}`;
        } else if (!newKey) {
            e.target.value = oldKey;
        }
    });

    deleteButton.addEventListener('click', () => {
        const varKey = deleteButton.getAttribute('data-var-key');
        delete state.variables[varKey];
        state.cicdVariables.delete(varKey);
        renderVariables();
    });
}

function addVariable() {
    let counter = 1;
    let newKey = 'NEW_VARIABLE';
    while (state.variables.hasOwnProperty(newKey)) {
        newKey = `NEW_VARIABLE_${counter++}`;
    }

    state.variables[newKey] = '';
    renderVariables();

    setTimeout(() => {
        const lastKeyInput = document.querySelector('#variablesList .variable-row:last-child .variable-key');
        if (lastKeyInput) lastKeyInput.select();
    }, 0);
}
