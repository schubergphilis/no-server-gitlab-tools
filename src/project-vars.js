import { store } from './storage.js';

// Variables last used per project, saved after a successful launch and
// restored the next time the project is selected.

export function saveProjectVariables(projectId, variables) {
    store.update('projectVars', all => ({ ...all, [projectId]: variables }), {});
}

export function loadProjectVariables(projectId) {
    return store.get('projectVars', {})[projectId] || null;
}
