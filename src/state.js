// Single source of truth for application state, imported wherever needed.
// All UI sections are shown/hidden imperatively — there is no reactive framework.
export const state = {
    accessToken: null,
    currentUser: null,
    selectedProject: null,
    selectedBranch: null,
    projects: [],
    branches: [],
    variables: {},
    variableOptions: {},
    variableMaps: [],
    currentVariableMap: null,
    cicdVariables: new Set()
};
