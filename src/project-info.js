import { gitlabAPI } from './api.js';
import { fetchCicdSources, cicdRows, cicdTableHtml } from './cicd-variables.js';
import { byId, escapeHtml } from './dom.js';

// CONFIG is a runtime global provided by public/config.js.

// The Project Info tab: description-level facts about a project, its last
// pipeline, branches and recent commits.

export async function showProjectInfo(project) {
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
        // Loaded separately: it needs Maintainer access and must not fail the page.
        loadCicdVariables(details);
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

// Guards against a slow response for a previously shown project.
let cicdRequest = 0;

// Lists the CI/CD variables that apply to a project: its own and those of every
// ancestor group, with the level each comes from.
async function loadCicdVariables(project) {
    const el = byId('infoCicdVariables');
    const request = ++cicdRequest;
    el.innerHTML = '<span class="ui grey tiny label">Loading variables...</span>';

    const results = await fetchCicdSources(project);
    if (request !== cicdRequest) return;
    el.innerHTML = cicdTableHtml(results, cicdRows(results));
}
