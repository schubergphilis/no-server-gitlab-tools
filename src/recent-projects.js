import { store } from './storage.js';
import { toProjectData } from './project-search.js';

// Storage for the recently used projects (last 3). The Pipeline tab's project
// list shows them while the search box is empty.

// Listeners are told when the list changes (see projects.js).
const listeners = [];
export function onRecentProjectsChange(listener) {
    listeners.push(listener);
}

export function loadRecentProjects() {
    listeners.forEach(listener => listener());
}

export function getRecentProjects() {
    const recent = store.get('recentProjects', []);
    return Array.isArray(recent) ? recent : [];
}

export function addToRecentProjects(project) {
    const recent = getRecentProjects().filter(p => p.id !== project.id);
    recent.unshift(toProjectData(project));
    store.set('recentProjects', recent.slice(0, 3));
    loadRecentProjects();
}
