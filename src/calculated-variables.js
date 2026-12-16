import { gitlabAPI } from './api.js';
import { byId } from './dom.js';
import { fetchCicdSources, cicdRows, cicdTableHtml, sortByKeyThenScope } from './cicd-variables.js';

// The "Calculated variables" modal on a launch result: the CI/CD variables of
// the project and its groups, updated with the variables passed to the pipeline.

// Guards against a slow response for a previously opened modal.
let request = 0;

// `project` is the project the pipeline was launched for (id is enough);
// `passedVariables` is the launch snapshot: [{ key, value }].
export async function openCalculatedVariables(project, passedVariables) {
    const body = byId('calcVarsBody');
    const current = ++request;
    body.innerHTML = '<div class="ui active centered inline loader"></div>';
    window.$('#calcVarsModal').modal({ autofocus: false }).modal('show');

    try {
        const details = await gitlabAPI(`/projects/${project.id}`);
        const results = await fetchCicdSources(details);
        if (current !== request) return;
        body.innerHTML = cicdTableHtml(results, calculateRows(cicdRows(results), passedVariables));
    } catch (error) {
        if (current !== request) return;
        body.innerHTML = '<div class="ui error message">Failed to load variables.</div>';
    }
}

// Merges CI/CD rows (nearest source first) with the passed pipeline variables.
function calculateRows(rows, passedVariables) {
    // A key + environment scope set at several levels: the nearest level wins.
    const seen = new Set();
    let effective = rows.filter(row => {
        const id = `${row.key}\0${row.environment_scope || '*'}`;
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
    });

    // Pipeline variables replace every CI/CD value of the same key.
    const passed = passedVariables.map(({ key, value }) => {
        const replaced = [...new Set(effective.filter(r => r.key === key).map(r => r.level.split(':')[0]))];
        return {
            key,
            value,
            environment_scope: '*',
            level: 'Pipeline',
            overrides: replaced.join(', ')
        };
    });
    const passedKeys = new Set(passed.map(p => p.key));
    effective = effective.filter(row => !passedKeys.has(row.key));

    // Stable sort: ties keep their order, so Pipeline rows come first.
    return [...passed, ...effective].sort(sortByKeyThenScope);
}
