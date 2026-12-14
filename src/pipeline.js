import { state } from './state.js';
import { gitlabAPI, gitlabAPIAll } from './api.js';
import { byId, on, escapeHtml } from './dom.js';

// CONFIG is a runtime global provided by public/config.js.

// Functions referenced by CONFIG.options[*].value via the "function:name(args)" syntax.
// Each returns an array of strings used to populate a dropdown.
const optionValueFunctions = {
    async getBranchNames(projectPath) {
        const branches = await gitlabAPIAll(`/projects/${encodeURIComponent(projectPath)}/repository/branches`);
        return branches.map(b => b.name);
    },
    async getPipelineSources() {
        return [
            "merge_request_event",
            "push",
            "parent_pipeline",
            "pipeline",
            "trigger",
            "schedule",
            "web",
        ]
    }
};

export function initPipeline() {
    on('branchSelect', 'change', handleBranchSelection);
    on('triggerButton', 'click', triggerPipeline);
    on('addVariableButton', 'click', addVariable);
    on('variableMapSelect', 'change', handleVariableMapSelection);
    on('browseCatalogButton', 'click', openCatalog);
    on('catalogFilter', 'input', renderCatalogList);
    on('catalogAddButton', 'click', addSelectedCatalogVariable);
}

// --- Variable catalog (CONFIG.variable_catalog) ---

let selectedCatalogKey = null;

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

export async function fetchBranches(projectId) {
    const branchSelect = byId('branchSelect');
    branchSelect.innerHTML = '<option value="">Loading branches and tags...</option>';

    try {
        const [project, branches, tags] = await Promise.all([
            gitlabAPI(`/projects/${projectId}`),
            gitlabAPIAll(`/projects/${projectId}/repository/branches`),
            gitlabAPIAll(`/projects/${projectId}/repository/tags`),
        ]);
        const defaultBranch = project.default_branch;

        state.branches = branches;

        branchSelect.innerHTML = '<option value="">Select a branch or tag...</option>';

        if (branches.length) {
            const branchGroup = document.createElement('optgroup');
            branchGroup.label = '🌿 Branches';
            branches.forEach(branch => {
                const option = document.createElement('option');
                option.value = branch.name;
                option.textContent = `🌿 ${branch.name}`;
                if (branch.name === defaultBranch) option.selected = true;
                branchGroup.appendChild(option);
            });
            branchSelect.appendChild(branchGroup);
        }

        if (tags.length) {
            const tagGroup = document.createElement('optgroup');
            tagGroup.label = '🏷️ Tags';
            tags.forEach(tag => {
                const option = document.createElement('option');
                option.value = tag.name;
                option.textContent = `🏷️ ${tag.name}`;
                tagGroup.appendChild(option);
            });
            branchSelect.appendChild(tagGroup);
        }

        if (branchSelect.value) handleBranchSelection();
    } catch (error) {
        branchSelect.innerHTML = '<option value="">Error loading branches and tags</option>';
        throw error;
    }
}

function handleBranchSelection() {
    state.selectedBranch = byId('branchSelect').value;
    byId('triggerSection').style.display = state.selectedBranch ? 'block' : 'none';
    if (state.selectedBranch) byId('pipelineResult').style.display = 'none';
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

async function resolveOptionValue(value) {
    if (Array.isArray(value)) {
        return { options: value };
    }
    if (typeof value === 'string' && value.startsWith('function:')) {
        const parsed = parseFunctionCall(value);
        if (!parsed) throw new Error(`Invalid function syntax: ${value}`);
        const fn = optionValueFunctions[parsed.fnName];
        if (!fn) throw new Error(`Unknown function: ${parsed.fnName}`);
        const result = await fn(...parsed.args);
        if (!Array.isArray(result)) throw new Error(`${parsed.fnName} did not return an array`);
        return { options: result };
    }
    return { value: String(value) };
}

function parseFunctionCall(str) {
    const match = str.match(/^function:(\w+)\((.*)\)$/);
    if (!match) return null;
    const argsStr = match[2].trim();
    const args = argsStr === ''
        ? []
        : (argsStr.match(/'[^']*'|"[^"]*"|[^,]+/g) || []).map(s => {
            s = s.trim();
            if ((s.startsWith("'") && s.endsWith("'")) || (s.startsWith('"') && s.endsWith('"'))) {
                return s.slice(1, -1);
            }
            return s;
        });
    return { fnName: match[1], args };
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

async function apiRequest(method, endpoint, body) {
    const opts = {
        method,
        headers: {
            'Authorization': `Bearer ${state.accessToken}`,
            'Content-Type': 'application/json'
        }
    };
    if (body !== undefined) opts.body = JSON.stringify(body);
    const response = await fetch(`${CONFIG.gitlabUrl}/api/v4${endpoint}`, opts);
    return response;
}

function parseApiError(response, data) {
    if (data && data.message) {
        if (typeof data.message === 'object') {
            const errors = [];
            for (const value of Object.values(data.message)) {
                errors.push(...(Array.isArray(value) ? value : [value]));
            }
            return errors.join(', ');
        }
        return data.message;
    }
    if (data && data.error) return data.error;
    return `HTTP ${response.status} ${response.statusText}`;
}

// Collapsible overview of the variables sent with a launch. Open for the
// newest launch; markEntryStale() collapses it when a newer one arrives.
function renderPassedVariables(variables) {
    if (variables.length === 0) {
        return '<p class="pipeline-vars-empty">No variables passed.</p>';
    }
    const rows = variables.map(({ key, value, viaCicd }) => `
        <tr>
            <td class="pipeline-vars-key"><code>${escapeHtml(key)}</code></td>
            <td class="pipeline-vars-value">${value === '' ? '<em>(empty)</em>' : escapeHtml(value)}</td>
            <td>${viaCicd ? '<span class="ui mini label">CI/CD</span>' : ''}</td>
        </tr>`).join('');
    return `
        <details class="pipeline-vars" open>
            <summary>Variables passed (${variables.length})</summary>
            <table class="pipeline-vars-table"><tbody>${rows}</tbody></table>
        </details>`;
}

async function triggerPipeline() {
    if (!state.selectedProject || !state.selectedBranch) return;

    const triggerButton = byId('triggerButton');
    const pipelineResult = byId('pipelineResult');

    triggerButton.classList.add('loading');
    triggerButton.disabled = true;

    const projectId = state.selectedProject.id;
    const cicdKeys = [...state.cicdVariables].filter(k => Object.prototype.hasOwnProperty.call(state.variables, k));
    const createdCicdKeys = [];
    // Snapshot of what is being sent; state.variables can change after launch.
    const passedVariables = Object.entries(state.variables)
        .map(([key, value]) => ({ key, value, viaCicd: state.cicdVariables.has(key) }));

    try {
        // Split variables into inline and CI/CD-injected
        const inlineVariables = Object.entries(state.variables)
            .filter(([key]) => !state.cicdVariables.has(key))
            .map(([key, value]) => ({ key, value, variable_type: 'env_var' }));

        // Handle CI/CD variable injection
        if (cicdKeys.length > 0) {
            // Fetch existing project CI/CD variables and check for conflicts
            const existingResponse = await apiRequest('GET', `/projects/${projectId}/variables?per_page=100`);
            if (!existingResponse.ok) {
                const data = await existingResponse.json().catch(() => ({}));
                throw new Error(`Could not fetch project CI/CD variables: ${parseApiError(existingResponse, data)}`);
            }
            const existingVars = await existingResponse.json();
            const existingKeys = new Set(existingVars.map(v => v.key));

            const conflicts = cicdKeys.filter(k => existingKeys.has(k));
            if (conflicts.length > 0) {
                throw new Error(
                    `Cannot proceed: the following CI/CD variable${conflicts.length > 1 ? 's' : ''} already exist${conflicts.length === 1 ? 's' : ''} on this project and would be overwritten: ${conflicts.join(', ')}`
                );
            }

            // Create each CI/CD variable
            for (const key of cicdKeys) {
                const createResponse = await apiRequest('POST', `/projects/${projectId}/variables`, {
                    key,
                    value: state.variables[key],
                    variable_type: 'env_var',
                    masked: false,
                    protected: false
                });
                if (!createResponse.ok) {
                    const data = await createResponse.json().catch(() => ({}));
                    throw new Error(`Failed to create CI/CD variable "${key}": ${parseApiError(createResponse, data)}`);
                }
                createdCicdKeys.push(key);
            }
        }

        // Trigger the pipeline
        const response = await apiRequest(
            'POST',
            `/projects/${projectId}/pipeline`,
            { ref: state.selectedBranch, variables: inlineVariables }
        );

        let pipelineData;
        try { pipelineData = await response.json(); } catch (e) { pipelineData = {}; }

        if (!response.ok) {
            throw new Error(parseApiError(response, pipelineData));
        }

        saveProjectVariables(projectId, state.variables);

        triggerButton.classList.remove('loading');
        triggerButton.disabled = false;

        pipelineResult.style.display = 'block';
        pipelineResult.querySelectorAll('.pipeline-entry').forEach(el => markEntryStale(el));
        const entry = document.createElement('div');
        entry.className = 'pipeline-entry';
        const cicdNote = createdCicdKeys.length > 0
            ? `<p style="margin-top:0.4rem; font-size:0.9em; opacity:0.85;">CI/CD variables injected and removed: <code>${escapeHtml(createdCicdKeys.join(', '))}</code></p>`
            : '';
        entry.innerHTML = `
            <div class="ui success message pipeline-message">
                <p><strong class="pipeline-status-text">Launched</strong></p>
                ${cicdNote}
                ${renderPassedVariables(passedVariables)}
                <div class="pipeline-actions" style="margin-top: 0.5rem; display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap;">
                    <a href="${escapeHtml(pipelineData.web_url)}" target="_blank" rel="noopener" class="ui small primary button">
                        <i class="external link alternate icon"></i>
                        View Pipeline #${escapeHtml(pipelineData.id)}
                    </a>
                    <button class="ui small red button pipeline-cancel-btn" style="display:none;">
                        <i class="stop icon"></i>
                        Cancel Pipeline
                    </button>
                </div>
            </div>
        `;
        pipelineResult.prepend(entry);
        entry.scrollIntoView({ behavior: 'smooth', block: 'center' });
        startPipelinePolling(entry, projectId, pipelineData.id);

    } catch (error) {
        triggerButton.classList.remove('loading');
        triggerButton.disabled = false;

        pipelineResult.style.display = 'block';
        pipelineResult.querySelectorAll('.pipeline-error').forEach(el => el.remove());
        const errorEntry = document.createElement('div');
        errorEntry.className = 'pipeline-error';
        errorEntry.innerHTML = `
            <div class="ui error message">
                <p><strong>Failed to launch pipeline:</strong></p>
                <p>${escapeHtml(error.message || String(error))}</p>
            </div>
        `;
        pipelineResult.prepend(errorEntry);
    } finally {
        // Always clean up any CI/CD variables that were successfully created
        for (const key of createdCicdKeys) {
            await apiRequest('DELETE', `/projects/${projectId}/variables/${encodeURIComponent(key)}`)
                .catch(() => {});
        }
    }
}

const TERMINAL_STATUSES = new Set(['success', 'failed', 'canceled', 'skipped', 'manual', 'blocked']);
const RUNNING_STATUSES  = new Set(['created', 'pending', 'running', 'waiting_for_resource', 'preparing', 'scheduled']);

const STATUS_LABEL = {
    created:              'Created',
    pending:              'Pending',
    running:              'Running…',
    waiting_for_resource: 'Waiting',
    preparing:            'Preparing',
    scheduled:            'Scheduled',
    success:              'Passed',
    failed:               'Failed',
    canceled:             'Cancelled',
    skipped:              'Skipped',
    manual:               'Manual',
    blocked:              'Blocked',
};

function applyStatusToEntry(entry, status) {
    const msg = entry.querySelector('.pipeline-message');
    const statusText = entry.querySelector('.pipeline-status-text');
    const cancelBtn = entry.querySelector('.pipeline-cancel-btn');

    if (statusText) {
        statusText.textContent = STATUS_LABEL[status] || status;
    }

    if (cancelBtn) {
        cancelBtn.style.display = RUNNING_STATUSES.has(status) ? '' : 'none';
    }

    if (msg) {
        msg.classList.remove('success', 'error', 'warning', 'pipeline-message--cancelled');
        if (status === 'failed') {
            msg.classList.add('error');
        } else if (status === 'canceled' || status === 'skipped') {
            msg.classList.add('pipeline-message--cancelled');
        } else {
            msg.classList.add('success');
        }
    }
}

function markEntryStale(entry) {
    entry.classList.add('stale');
    const vars = entry.querySelector('.pipeline-vars');
    if (vars) vars.open = false;
    const cancelBtn = entry.querySelector('.pipeline-cancel-btn');
    if (cancelBtn) cancelBtn.style.display = 'none';
    if (entry._stopPolling) {
        entry._stopPolling();
    }
}

function startPipelinePolling(entry, projectId, pipelineId) {
    let stopped = false;
    let timeoutId = null;

    entry._stopPolling = () => {
        stopped = true;
        if (timeoutId) clearTimeout(timeoutId);
    };

    const cancelBtn = entry.querySelector('.pipeline-cancel-btn');
    if (cancelBtn) {
        cancelBtn.addEventListener('click', async () => {
            cancelBtn.classList.add('loading');
            cancelBtn.disabled = true;
            try {
                const resp = await apiRequest('POST', `/projects/${projectId}/pipelines/${pipelineId}/cancel`);
                if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            } catch (e) {
                cancelBtn.classList.remove('loading');
                cancelBtn.disabled = false;
            }
            // Status update will arrive on the next poll
        });
    }

    async function poll() {
        if (stopped) return;
        try {
            const resp = await apiRequest('GET', `/projects/${projectId}/pipelines/${pipelineId}`);
            if (!resp.ok) return;
            const data = await resp.json();
            applyStatusToEntry(entry, data.status);
            if (TERMINAL_STATUSES.has(data.status)) return;
        } catch (_) {}
        if (!stopped) {
            timeoutId = setTimeout(poll, 5000);
        }
    }

    poll();
}

function saveProjectVariables(projectId, variables) {
    localStorage.setItem(`project_vars_${projectId}`, JSON.stringify(variables));
}

export function loadProjectVariables(projectId) {
    const saved = localStorage.getItem(`project_vars_${projectId}`);
    if (!saved) return null;
    try {
        return JSON.parse(saved);
    } catch (e) {
        return null;
    }
}
