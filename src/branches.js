import { state } from './state.js';
import { gitlabAPI, gitlabAPIAll } from './api.js';
import { byId, on } from './dom.js';

// Branch / tag picker for the selected project.

export function initBranches() {
    on('branchSelect', 'change', handleBranchSelection);
}

export async function fetchBranches(projectId) {
    const branchSelect = byId('branchSelect');
    branchSelect.innerHTML = '<option value="">Loading branches and tags...</option>';

    try {
        const [project, branches, tags] = await Promise.all([
            gitlabAPI(`/projects/${projectId}`),
            gitlabAPIAll(`/projects/${projectId}/repository/branches`),
            gitlabAPIAll(`/projects/${projectId}/repository/tags`),
        ]);
        const defaultBranch = project.default_branch;

        state.branches = branches;

        branchSelect.innerHTML = '<option value="">Select a branch or tag...</option>';

        if (branches.length) {
            const branchGroup = document.createElement('optgroup');
            branchGroup.label = '🌿 Branches';
            branches.forEach(branch => {
                const option = document.createElement('option');
                option.value = branch.name;
                option.textContent = `🌿 ${branch.name}`;
                if (branch.name === defaultBranch) option.selected = true;
                branchGroup.appendChild(option);
            });
            branchSelect.appendChild(branchGroup);
        }

        if (tags.length) {
            const tagGroup = document.createElement('optgroup');
            tagGroup.label = '🏷️ Tags';
            tags.forEach(tag => {
                const option = document.createElement('option');
                option.value = tag.name;
                option.textContent = `🏷️ ${tag.name}`;
                tagGroup.appendChild(option);
            });
            branchSelect.appendChild(tagGroup);
        }

        if (branchSelect.value) handleBranchSelection();
    } catch (error) {
        branchSelect.innerHTML = '<option value="">Error loading branches and tags</option>';
        throw error;
    }
}

function handleBranchSelection() {
    state.selectedBranch = byId('branchSelect').value;
    byId('triggerSection').style.display = state.selectedBranch ? 'block' : 'none';
    if (state.selectedBranch) byId('pipelineResult').style.display = 'none';
}
