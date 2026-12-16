import { gitlabAPIAll } from './api.js';
import { escapeHtml } from './dom.js';

// CONFIG is a runtime global provided by public/config.js.

// Reading and rendering the CI/CD variables that apply to a project: its own
// and those of every ancestor group. Used by the Project Info tab and the
// "Calculated variables" modal on the Pipeline tab.

// Fetches the variables of the project and its ancestor groups. `project` is
// the full GitLab project (it needs `namespace`). Each source can fail on its
// own (403 without Maintainer access), so the result is one entry per source:
// { level, url, variables } or { level, url, error }, nearest source first.
export async function fetchCicdSources(project) {
    const groupPaths = [];
    const namespace = project.namespace;
    if (namespace && namespace.kind === 'group') {
        const parts = namespace.full_path.split('/');
        for (let i = 1; i <= parts.length; i++) groupPaths.push(parts.slice(0, i).join('/'));
    }

    const settings = '/-/settings/ci_cd#js-cicd-variables-settings';
    const sources = [
        {
            level: 'Project',
            endpoint: `/projects/${project.id}/variables`,
            url: `${CONFIG.gitlabUrl}/${project.path_with_namespace}${settings}`
        },
        ...groupPaths.reverse().map(path => ({
            level: `Group: ${path}`,
            endpoint: `/groups/${encodeURIComponent(path)}/variables`,
            url: `${CONFIG.gitlabUrl}/groups/${path}${settings}`
        }))
    ];
    return Promise.all(sources.map(async ({ endpoint, ...source }) => {
        try {
            return { ...source, variables: await gitlabAPIAll(endpoint) };
        } catch (error) {
            return { ...source, error: error.message };
        }
    }));
}

// Per source: sorted by key so every environment value of a key sits together.
export function sortByKeyThenScope(a, b) {
    return a.key.localeCompare(b.key)
        || (a.environment_scope || '*').localeCompare(b.environment_scope || '*');
}

// Flat list of rows ({ ...variable, level, url }) from fetchCicdSources().
export function cicdRows(results) {
    return results.flatMap(r => (r.variables || [])
        .map(v => ({ ...v, level: r.level, url: r.url }))
        .sort(sortByKeyThenScope));
}

// The table for the given rows, plus a note for sources that could not be read.
export function cicdTableHtml(results, rows) {
    const failed = results.filter(r => r.error);

    let html = '';
    if (rows.length) {
        html += `<table class="ui very compact small table info-cicd-table">
            <thead><tr><th>Key</th><th>Environment</th><th>Value</th><th>Level</th></tr></thead>
            <tbody>${rows.map((row, i) => {
                // Repeat the key only when it starts a new key (or level).
                const prev = rows[i - 1];
                const sameKey = prev && prev.key === row.key && prev.level === row.level;
                return cicdRow(row, !sameKey);
            }).join('')}</tbody>
        </table>`;
    } else if (failed.length < results.length) {
        html += '<span class="ui grey tiny label">No variables</span>';
    }
    if (failed.length) {
        html += `<p class="field-hint">Could not read: ${failed.map(r => escapeHtml(`${r.level} (${r.error})`)).join(', ')}. Viewing variables needs Maintainer access.</p>`;
    }
    return html;
}

function cicdRow(variable, showKey) {
    let value;
    if (variable.masked || variable.hidden) {
        value = '<span class="ui tiny grey label">masked</span>';
    } else if (variable.value === '' || variable.value == null) {
        value = '<em>(empty)</em>';
    } else {
        value = `<code class="info-cicd-value">${escapeHtml(variable.value)}</code>`;
    }
    const scope = variable.environment_scope && variable.environment_scope !== '*'
        ? `<code>${escapeHtml(variable.environment_scope)}</code>`
        : '<span class="info-list-date">All</span>';
    const link = (color, text) =>
        `<a href="${escapeHtml(variable.url)}" target="_blank" rel="noopener" class="ui tiny ${color} label" title="Open the CI/CD variables settings">${text} <i class="external link icon" style="margin: 0 0 0 0.25rem;"></i></a>`;
    let level;
    if (variable.level === 'Project') {
        level = link('blue', 'Project');
    } else if (variable.level === 'Pipeline') {
        level = '<span class="ui tiny green label">Pipeline</span>';
        if (variable.overrides) {
            level += ` <span class="info-list-date">overrides ${escapeHtml(variable.overrides)}</span>`;
        }
    } else {
        level = `${link('orange', 'Group')} <span class="info-list-date">${escapeHtml(variable.level.replace('Group: ', ''))}</span>`;
    }
    // Pipeline variable that replaced a CI/CD value
    const updatedIcon = variable.overrides
        ? ` <i class="yellow exchange icon" title="Updated: replaces the CI/CD value from ${escapeHtml(variable.overrides)}"></i>`
        : '';
    return `<tr${showKey ? '' : ' class="info-cicd-continued"'}>
        <td>${showKey ? `<code>${escapeHtml(variable.key)}</code>${updatedIcon}` : ''}</td>
        <td>${scope}</td>
        <td>${value}</td>
        <td>${level}</td>
    </tr>`;
}
