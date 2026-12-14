import { state } from './state.js';
import { gitlabAPI } from './api.js';
import { byId, on, escapeHtml } from './dom.js';
import {
    getApplicableVariableMaps,
    hasApplicableVariableMaps,
    loadProjectVariables,
    fetchBranches,
    populateVariableMapDropdown,
    renderOptionButtons,
    renderCatalogButton,
    renderVariables
} from './pipeline.js';

// CONFIG is a runtime global provided by public/config.js.

export function initProjects() {
    on('closeRecentProjects', 'click', closeRecentProjects);

    byId('projectSearch').addEventListener('input',
        makeProjectSearchHandler(
            byId('projectSearch'),
            byId('projectSearchWrapper'),
            byId('projectList'),
            selectProject
        )
    );

    byId('infoProjectSearch').addEventListener('input',
        makeProjectSearchHandler(
            byId('infoProjectSearch'),
            byId('infoProjectSearchWrapper'),
            byId('infoProjectList'),
            selectInfoProject
        )
    );
}

// Builds a reusable input → project-list search handler.
// Manages its own debounce timeout and renders results into listEl.
// onSelect(project) is called when the user clicks a result card.
function makeProjectSearchHandler(inputEl, wrapperEl, listEl, onSelect) {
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
                document.querySelectorAll('.project-card, .recent-project-card').forEach(c => c.classList.remove('is-selected'));
                card.classList.add('is-selected');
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

async function selectProject(project) {
    state.selectedProject = project;
    state.selectedBranch = null;
    state.variableMaps = getApplicableVariableMaps(project);
    state.variables = loadProjectVariables(project.id) || {};
    state.variableOptions = {};

    byId('branchProjectName').textContent = project.name;
    byId('variablesProjectName').textContent = project.name;

    addToRecentProjects(project);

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

async function selectInfoProject(project) {
    addToRecentProjects(project);
    const infoDisplay = byId('infoDisplay');
    infoDisplay.style.display = 'block';

    byId('infoProjectLink').textContent = project.name;
    byId('infoProjectLink').href = `${CONFIG.gitlabUrl}/${project.path_with_namespace}`;
    byId('infoProjectPath').textContent = project.path_with_namespace;

    byId('infoError').style.display = 'none';
    byId('infoDetails').style.display = 'none';
    byId('infoLoading').style.display = 'block';

    try {
        const [details, pipelines, branches, commits] = await Promise.all([
            gitlabAPI(`/projects/${project.id}`),
            gitlabAPI(`/projects/${project.id}/pipelines?per_page=1&order_by=id&sort=desc`),
            gitlabAPI(`/projects/${project.id}/repository/branches?per_page=100`),
            gitlabAPI(`/projects/${project.id}/repository/commits?per_page=10`)
        ]);
        renderProjectInfo(details, pipelines[0] || null, branches, commits);
    } catch (error) {
        byId('infoLoading').style.display = 'none';
        const errorEl = byId('infoError');
        errorEl.textContent = `Failed to load project details: ${error.message}`;
        errorEl.style.display = 'block';
    }
}

function renderProjectInfo(project, lastPipeline, branches, commits) {
    byId('infoLoading').style.display = 'none';
    byId('infoDetails').style.display = 'block';

    byId('infoProjectId').textContent = project.id;

    byId('infoCicdLink').href =
        `${CONFIG.gitlabUrl}/${project.path_with_namespace}/-/settings/ci_cd#js-cicd-variables-settings`;

    byId('infoCicdEnabled').innerHTML = statusIcon(project.jobs_enabled);

    // infrastructure_access_level reflects whether the Terraform state feature is enabled
    const infraLevel = project.infrastructure_access_level;
    byId('infoTerraform').innerHTML =
        infraLevel ? statusIcon(infraLevel !== 'disabled') : statusIcon(null);

    const pipelineEl = byId('infoLastPipeline');
    if (lastPipeline) {
        const colorMap = { passed: 'green', failed: 'red', running: 'blue', pending: 'yellow', canceled: 'grey', skipped: 'grey', created: 'grey', manual: 'teal' };
        const color = colorMap[lastPipeline.status] || 'grey';
        pipelineEl.innerHTML = `<a href="${escapeHtml(lastPipeline.web_url)}" target="_blank" rel="noopener" class="ui ${color} tiny label">#${escapeHtml(lastPipeline.id)} &middot; ${escapeHtml(lastPipeline.status)} &middot; ${escapeHtml(lastPipeline.ref)}</a>`;
    } else {
        pipelineEl.innerHTML = '<span class="ui grey tiny label">None</span>';
    }

    renderBranches(project, branches);
    renderCommits(project, commits);
}

function renderBranches(project, branches) {
    const defaultBranch = project.default_branch;
    const branchUrl = name => `${CONFIG.gitlabUrl}/${project.path_with_namespace}/-/tree/${encodeURIComponent(name)}`;

    function branchLink(branch) {
        const isDefault = branch.name === defaultBranch;
        const date = branch.commit?.committed_date
            ? formatDate(branch.commit.committed_date)
            : '';
        const defaultBadge = isDefault
            ? ' <span class="ui tiny teal label">default</span>'
            : '';
        return `<div class="info-list-item">
            <a href="${escapeHtml(branchUrl(branch.name))}" target="_blank" rel="noopener">${escapeHtml(branch.name)}</a>${defaultBadge}
            <span class="info-list-date">${date}</span>
        </div>`;
    }

    // Pinned branches: main/master and develop, if they exist
    const pinnedNames = ['main', 'master', 'develop'];
    const pinnedBranches = pinnedNames
        .map(n => branches.find(b => b.name === n))
        .filter(Boolean);

    // 5 most recently committed branches, excluding pinned ones
    const pinnedSet = new Set(pinnedBranches.map(b => b.name));
    const recentBranches = branches
        .filter(b => !pinnedSet.has(b.name))
        .sort((a, b) => new Date(b.commit?.committed_date || 0) - new Date(a.commit?.committed_date || 0))
        .slice(0, 5);

    let html = '';
    if (pinnedBranches.length) {
        html += pinnedBranches.map(branchLink).join('');
        if (recentBranches.length) html += '<div class="info-list-divider"></div>';
    }
    html += recentBranches.map(branchLink).join('');

    byId('infoBranches').innerHTML = html || '<span class="ui grey tiny label">None</span>';
}

function renderCommits(project, commits) {
    const el = byId('infoCommits');
    if (!commits.length) {
        el.innerHTML = '<span class="ui grey tiny label">None</span>';
        return;
    }
    el.innerHTML = commits.map(commit => {
        const url = `${CONFIG.gitlabUrl}/${project.path_with_namespace}/-/commit/${commit.id}`;
        const date = commit.committed_date ? formatDate(commit.committed_date) : '';
        const short = escapeHtml(commit.id.slice(0, 8));
        const message = escapeHtml(commit.title || commit.message?.split('\n')[0] || '');
        return `<div class="info-list-item">
            <a href="${escapeHtml(url)}" target="_blank" rel="noopener" class="info-commit-hash">${short}</a>
            <span class="info-commit-message">${message}</span>
            <span class="info-list-date">${date}</span>
        </div>`;
    }).join('');
}

function formatDate(isoString) {
    const d = new Date(isoString);
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function statusIcon(value) {
    if (value === null || value === undefined) return '<i class="grey question circle icon"></i>';
    return value
        ? '<i class="green check circle icon"></i>'
        : '<i class="red times circle icon"></i>';
}

export function loadRecentProjects() {
    const recentSection = byId('recentProjectsSection');
    const recentList = byId('recentProjectsList');
    const recent = getRecentProjects();

    if (recent.length === 0 || localStorage.getItem('recentProjectsClosed') === 'true') {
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
            document.querySelectorAll('.project-card, .recent-project-card').forEach(c => c.classList.remove('is-selected'));
            card.classList.add('is-selected');
            selectProject(project);
        });
        recentList.appendChild(card);
    });
}

function getRecentProjects() {
    const recent = localStorage.getItem('recentProjects');
    if (!recent) return [];
    try {
        return JSON.parse(recent);
    } catch (e) {
        return [];
    }
}

function addToRecentProjects(project) {
    let recent = getRecentProjects().filter(p => p.id !== project.id);
    recent.unshift({
        id: project.id,
        name: project.name,
        path_with_namespace: project.path_with_namespace,
        isConfigured: hasApplicableVariableMaps(project)
    });
    localStorage.setItem('recentProjects', JSON.stringify(recent.slice(0, 3)));
    loadRecentProjects();
}

function closeRecentProjects() {
    byId('recentProjectsSection').style.display = 'none';
    localStorage.setItem('recentProjectsClosed', 'true');
}

function toProjectData(project) {
    return {
        id: project.id,
        name: project.name,
        path_with_namespace: project.path_with_namespace,
        isConfigured: hasApplicableVariableMaps(project)
    };
}
