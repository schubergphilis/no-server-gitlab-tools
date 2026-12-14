import { gitlabAPI } from './api.js';
import { escapeHtml, selectCard } from './dom.js';
import { hasApplicableVariableMaps } from './variable-maps.js';

// Project lookup box: accepts a GitLab URL, a numeric ID or a search term and
// lists matching projects as clickable cards.

// The subset of a GitLab project that is kept for lists and "recent projects".
export function toProjectData(project) {
    return {
        id: project.id,
        name: project.name,
        path_with_namespace: project.path_with_namespace,
        isConfigured: hasApplicableVariableMaps(project)
    };
}

// Builds a reusable input → project-list search handler.
// Manages its own debounce timeout and renders results into listEl.
// onSelect(project) is called when the user clicks a result card.
export function makeProjectSearchHandler(inputEl, wrapperEl, listEl, onSelect) {
    let timeout = null;

    function showHint() {
        listEl.innerHTML = '<p class="field-hint">Enter a GitLab URL, Project ID, or search term above</p>';
    }

    function render(projects, heading) {
        listEl.innerHTML = '';

        if (heading) {
            const el = document.createElement('p');
            el.className = 'project-list-heading';
            el.textContent = heading;
            listEl.appendChild(el);
        }

        if (projects.length === 0) {
            listEl.innerHTML += '<p class="field-hint">No projects found</p>';
            return;
        }

        projects.forEach(project => {
            const card = document.createElement('div');
            card.className = 'project-card';
            const badge = project.isConfigured
                ? '<span class="ui tiny blue basic label">Configured</span>'
                : '';
            card.innerHTML = `
                <div class="project-card-inner">
                    <div>
                        <div class="project-name">${escapeHtml(project.name)}</div>
                        <div class="project-path">${escapeHtml(project.path_with_namespace || '')}</div>
                        <div class="project-id">ID: ${escapeHtml(project.id)}</div>
                    </div>
                    ${badge}
                </div>
            `;
            card.addEventListener('click', () => {
                selectCard(card);
                onSelect(project);
            });
            listEl.appendChild(card);
        });

        if (projects.length === 1) {
            listEl.querySelector('.project-card').classList.add('is-selected');
            onSelect(projects[0]);
        }
    }

    function search(searchTerm) {
        if (timeout) clearTimeout(timeout);

        if (searchTerm.length < 3) {
            wrapperEl.classList.remove('loading');
            showHint();
            return;
        }

        const urlMatch = searchTerm.match(/gitlab[^/]*\/([^?#]+)/);
        if (urlMatch) {
            const projectPath = urlMatch[1].replace(/\/$/, '');
            wrapperEl.classList.add('loading');
            gitlabAPI(`/projects/${encodeURIComponent(projectPath)}`)
                .then(p => { wrapperEl.classList.remove('loading'); render([toProjectData(p)], 'Project from URL'); })
                .catch(() => { wrapperEl.classList.remove('loading'); showHint(); });
            return;
        }

        if (/^\d+$/.test(searchTerm)) {
            wrapperEl.classList.add('loading');
            gitlabAPI(`/projects/${searchTerm}`)
                .then(p => { wrapperEl.classList.remove('loading'); render([toProjectData(p)], 'Project by ID'); })
                .catch(() => { wrapperEl.classList.remove('loading'); showHint(); });
            return;
        }

        timeout = setTimeout(() => {
            wrapperEl.classList.add('loading');
            gitlabAPI(`/projects?search=${encodeURIComponent(searchTerm)}&membership=true&per_page=20`)
                .then(projects => { wrapperEl.classList.remove('loading'); render(projects.map(toProjectData), `Search Results for "${searchTerm}"`); })
                .catch(() => { wrapperEl.classList.remove('loading'); showHint(); });
        }, 500);
    }

    showHint();
    return (event) => search(event.target.value.trim());
}
