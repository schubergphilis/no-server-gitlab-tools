import { byId } from './dom.js';
import { makeProjectSearchHandler } from './project-search.js';
import { initRecentProjects, addToRecentProjects } from './recent-projects.js';
import { showProjectInfo } from './project-info.js';
import { openProject } from './pipeline.js';

// Project selection for the Pipeline and Project Info tabs: wires the two
// search boxes and the recent-projects list to what happens on selection.

export function initProjects() {
    initRecentProjects({ onSelect: selectProject });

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

async function selectProject(project) {
    addToRecentProjects(project);
    await openProject(project);
}

async function selectInfoProject(project) {
    addToRecentProjects(project);
    await showProjectInfo(project);
}
