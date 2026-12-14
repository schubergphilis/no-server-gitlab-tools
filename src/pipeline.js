import { state } from './state.js';
import { byId } from './dom.js';
import { loadProjectVariables } from './project-vars.js';
import { initBranches, fetchBranches } from './branches.js';
import { initVariables, renderVariables, renderOptionButtons } from './variables.js';
import { initVariableMaps, getApplicableVariableMaps, populateVariableMapDropdown } from './variable-maps.js';
import { initCatalog, renderCatalogButton } from './catalog.js';
import { initLaunch } from './launch.js';

// The Pipeline tab. This module only wires the parts together:
//   branches.js       branch / tag picker
//   variables.js      variable editor and option buttons
//   variable-maps.js  CONFIG.variable_maps presets
//   catalog.js        CONFIG.variable_catalog browser
//   launch.js         triggering the pipeline and showing its status

export function initPipeline() {
    initBranches();
    initVariables();
    initVariableMaps();
    initCatalog();
    initLaunch();
}

// Shows the pipeline form for a project the user picked.
export async function openProject(project) {
    state.selectedProject = project;
    state.selectedBranch = null;
    state.variableMaps = getApplicableVariableMaps(project);
    state.variables = loadProjectVariables(project.id) || {};
    state.variableOptions = {};

    byId('branchProjectName').textContent = project.name;
    byId('variablesProjectName').textContent = project.name;

    try {
        await fetchBranches(project.id);
        populateVariableMapDropdown();
        renderOptionButtons();
        renderCatalogButton();
        renderVariables();
        byId('branchSection').style.display = 'block';
        byId('variablesSection').style.display = 'block';
        const pipelineResultEl = byId('pipelineResult');
        pipelineResultEl.style.display = 'none';
        pipelineResultEl.innerHTML = '';
        setTimeout(() => {
            byId('variablesSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 100);
    } catch (error) {
        // branches section shows error state
    }
}
