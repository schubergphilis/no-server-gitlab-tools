import { state } from './state.js';
import { byId, on, escapeHtml } from './dom.js';
import { gitlabRequest, parseApiError } from './api.js';
import { saveProjectVariables } from './project-vars.js';
import { markEntryStale, startPipelinePolling } from './pipeline-status.js';
import { openCalculatedVariables } from './calculated-variables.js';

// Launching a pipeline: sends the variables (some optionally injected as
// temporary project CI/CD variables), then shows a result card that follows
// the pipeline's status.

export function initLaunch() {
    on('triggerButton', 'click', triggerPipeline);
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

        if (cicdKeys.length > 0) {
            await createCicdVariables(projectId, cicdKeys, createdCicdKeys);
        }

        const response = await gitlabRequest(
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

        const entry = showLaunchResult(pipelineResult, pipelineData, passedVariables, createdCicdKeys, state.selectedProject);
        startPipelinePolling(entry, projectId, pipelineData.id);

    } catch (error) {
        triggerButton.classList.remove('loading');
        triggerButton.disabled = false;

        showLaunchError(pipelineResult, error);
    } finally {
        // Always clean up any CI/CD variables that were successfully created
        await removeCicdVariables(projectId, createdCicdKeys);
    }
}

// Creates the given keys as project CI/CD variables. Each key is pushed onto
// `created` as soon as it exists, so the caller can clean up even when a later
// step throws.
async function createCicdVariables(projectId, keys, created) {
    // Fetch existing project CI/CD variables and check for conflicts
    const existingResponse = await gitlabRequest('GET', `/projects/${projectId}/variables?per_page=100`);
    if (!existingResponse.ok) {
        const data = await existingResponse.json().catch(() => ({}));
        throw new Error(`Could not fetch project CI/CD variables: ${parseApiError(existingResponse, data)}`);
    }
    const existingVars = await existingResponse.json();
    const existingKeys = new Set(existingVars.map(v => v.key));

    const conflicts = keys.filter(k => existingKeys.has(k));
    if (conflicts.length > 0) {
        throw new Error(
            `Cannot proceed: the following CI/CD variable${conflicts.length > 1 ? 's' : ''} already exist${conflicts.length === 1 ? 's' : ''} on this project and would be overwritten: ${conflicts.join(', ')}`
        );
    }

    for (const key of keys) {
        const createResponse = await gitlabRequest('POST', `/projects/${projectId}/variables`, {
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
        created.push(key);
    }
}

async function removeCicdVariables(projectId, keys) {
    for (const key of keys) {
        await gitlabRequest('DELETE', `/projects/${projectId}/variables/${encodeURIComponent(key)}`)
            .catch(() => {});
    }
}

// Collapsible overview of the variables sent with a launch. Open for the
// newest launch; markEntryStale() collapses it when a newer one arrives.
function renderPassedVariables(variables) {
    if (variables.length === 0) {
        return '<p class="pipeline-vars-empty">No additional variables passed.</p>';
    }
    const rows = variables.map(({ key, value, viaCicd }) => `
        <tr>
            <td class="pipeline-vars-key">${escapeHtml(key)}${viaCicd ? ' <span class="ui mini label">CI/CD</span>' : ''}</td>
            <td class="pipeline-vars-value">${value === '' ? '<em>(empty)</em>' : escapeHtml(value)}</td>
        </tr>`).join('');
    return `
        <details class="pipeline-vars" open>
            <summary>Variables passed (${variables.length})</summary>
            <table class="pipeline-vars-table"><tbody>${rows}</tbody></table>
        </details>`;
}

// Adds the result card for a launched pipeline; older cards collapse.
function showLaunchResult(pipelineResult, pipelineData, passedVariables, createdCicdKeys, project) {
    pipelineResult.style.display = 'block';
    pipelineResult.querySelectorAll('.pipeline-entry').forEach(el => markEntryStale(el));
    const entry = document.createElement('div');
    entry.className = 'pipeline-entry';
    const cicdNote = createdCicdKeys.length > 0
        ? `<p class="pipeline-cicd-note">CI/CD variables injected and removed: <code>${escapeHtml(createdCicdKeys.join(', '))}</code></p>`
        : '';
    entry.innerHTML = `
        <div class="ui success message pipeline-message">
            <div class="pipeline-status-row">
                <span class="pipeline-status-label">Status</span>
                <span class="ui small label pipeline-status-badge"><i class="icon"></i><span class="pipeline-status-text">Launched</span></span>
            </div>
            ${cicdNote}
            ${renderPassedVariables(passedVariables)}
            <div class="pipeline-actions">
                <a href="${escapeHtml(pipelineData.web_url)}" target="_blank" rel="noopener" class="ui small primary button">
                    <i class="external link alternate icon"></i>
                    View Pipeline #${escapeHtml(pipelineData.id)}
                </a>
                <button class="ui small red button pipeline-cancel-btn" style="display:none;">
                    <i class="stop icon"></i>
                    Cancel Pipeline
                </button>
                <button class="ui small basic button pipeline-calc-vars-btn">
                    <i class="calculator icon"></i>
                    Calculated variables
                </button>
            </div>
        </div>
    `;
    entry.querySelector('.pipeline-calc-vars-btn').addEventListener('click',
        () => openCalculatedVariables(project, passedVariables));
    pipelineResult.prepend(entry);
    entry.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return entry;
}

function showLaunchError(pipelineResult, error) {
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
}
