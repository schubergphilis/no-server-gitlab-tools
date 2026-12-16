import { gitlabAPI } from './api.js';
import { escapeHtml, selectCard } from './dom.js';
import { loadProjectVariables } from './project-vars.js';

// Project lookup box: accepts a GitLab URL, a numeric ID or a search term and
// lists matching projects as clickable cards.

// The subset of a GitLab project that is kept for lists and "recent projects".
export function toProjectData(project) {
    return {
        id: project.id,
        name: project.name,
        path_with_namespace: project.path_with_namespace
    };
}

// Builds a reusable input → project-list search handler.
// Manages its own debounce timeout and renders results into listEl.
// onSelect(project) is called when the user clicks a result card.
// options.getIdleProjects (optional) returns the projects to list while there
// is no search term (e.g. recent projects); without it a hint is shown.
// The returned handler has a refreshIdle() method to re-render that list.
export function makeProjectSearchHandler(inputEl, wrapperEl, listEl, onSelect, options = {}) {
    const { getIdleProjects } = options;
    let timeout = null;
    let selectedId = null;

    function showHint() {
        const idle = getIdleProjects ? getIdleProjects() : [];
        if (idle.length > 0) {
            render(idle, 'Recent projects', { autoSelect: false });
        } else {
            listEl.innerHTML = '<p class="field-hint">Enter a GitLab URL, Project ID, or search term above</p>';
        }
    }

    // Keeps the list at most 9 cards (5 rows when 2 per row) tall; further cards scroll.
    function limitHeight() {
        const cards = listEl.querySelectorAll('.project-card');
        if (cards.length <= 9) {
            listEl.style.maxHeight = 'none';
            return;
        }
        const height = cards[8].getBoundingClientRect().bottom - listEl.getBoundingClientRect().top;
        // 0 when the tab is hidden; fall back to the stylesheet's max-height.
        listEl.style.maxHeight = height > 0 ? `${Math.ceil(height)}px` : '';
    }

    function render(projects, heading, { autoSelect = true } = {}) {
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
            if (String(project.id) === String(selectedId)) card.classList.add('is-selected');
            // "Configured": variables were saved for this project after a launch.
            const badge = loadProjectVariables(project.id)
                ? '<span class="ui tiny blue basic label">Configured</span>'
                : '';
            card.innerHTML = `
                <div class="project-card-inner">
                    <div>
                        <div class="project-name">${escapeHtml(project.name)}</div>
                        <div class="project-path">${escapeHtml(project.path_with_namespace || '')}</div>
                    </div>
                    ${badge}
                </div>
            `;
            card.addEventListener('click', () => {
                selectedId = project.id;
                selectCard(card);
                onSelect(project);
            });
            listEl.appendChild(card);
        });

        limitHeight();

        if (autoSelect && projects.length === 1) {
            selectedId = projects[0].id;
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

    const handler = (event) => search(event.target.value.trim());
    // Re-render the idle list (recent projects) unless a search is showing.
    handler.refreshIdle = () => {
        if (inputEl.value.trim().length < 3) showHint();
    };
    return handler;
}
