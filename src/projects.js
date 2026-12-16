import { byId } from './dom.js';
import { makeProjectSearchHandler } from './project-search.js';
import { getRecentProjects, onRecentProjectsChange, addToRecentProjects } from './recent-projects.js';
import { showProjectInfo } from './project-info.js';
import { openProject } from './pipeline.js';

// Project selection for the Pipeline and Project Info tabs: wires the two
// search boxes to what happens on selection. The Pipeline tab's list shows the
// recent projects while the search box is empty.

export function initProjects() {
    const pipelineSearch = makeProjectSearchHandler(
        byId('projectSearch'),
        byId('projectSearchWrapper'),
        byId('projectList'),
        selectProject,
        { getIdleProjects: getRecentProjects }
    );
    byId('projectSearch').addEventListener('input', pipelineSearch);
    onRecentProjectsChange(pipelineSearch.refreshIdle);

    byId('infoProjectSearch').addEventListener('input',
        makeProjectSearchHandler(
            byId('infoProjectSearch'),
            byId('infoProjectSearchWrapper'),
            byId('infoProjectList'),
            selectInfoProject
        )
    );
}

async function selectProject(project) {
    addToRecentProjects(project);
    await openProject(project);
}

async function selectInfoProject(project) {
    addToRecentProjects(project);
    await showProjectInfo(project);
}
