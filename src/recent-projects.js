import { byId, on, escapeHtml, selectCard } from './dom.js';
import { store } from './storage.js';
import { toProjectData } from './project-search.js';

// The "Recent projects" shortcuts on the Pipeline tab (last 3 projects used).

let onSelect = () => {};

// `handlers.onSelect(project)` is called when a recent project is clicked.
export function initRecentProjects(handlers) {
    onSelect = handlers.onSelect;
    on('closeRecentProjects', 'click', closeRecentProjects);
}

export function loadRecentProjects() {
    const recentSection = byId('recentProjectsSection');
    const recentList = byId('recentProjectsList');
    const recent = getRecentProjects();

    if (recent.length === 0 || store.get('recentProjectsClosed') === true) {
        recentSection.style.display = 'none';
        return;
    }

    recentSection.style.display = 'block';
    recentList.innerHTML = '';

    recent.forEach(project => {
        const card = document.createElement('div');
        card.className = 'recent-project-card';
        card.innerHTML = `
            <div class="project-name">${escapeHtml(project.name)}</div>
            <div class="project-path">${escapeHtml(project.path_with_namespace || '')}</div>
        `;
        card.addEventListener('click', () => {
            selectCard(card);
            onSelect(project);
        });
        recentList.appendChild(card);
    });
}

function getRecentProjects() {
    const recent = store.get('recentProjects', []);
    return Array.isArray(recent) ? recent : [];
}

export function addToRecentProjects(project) {
    const recent = getRecentProjects().filter(p => p.id !== project.id);
    recent.unshift(toProjectData(project));
    store.set('recentProjects', recent.slice(0, 3));
    loadRecentProjects();
}

function closeRecentProjects() {
    byId('recentProjectsSection').style.display = 'none';
    store.set('recentProjectsClosed', true);
}
