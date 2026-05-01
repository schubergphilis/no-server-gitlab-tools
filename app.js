// Application State
const state = {
    accessToken: null,
    currentUser: null,
    selectedProject: null,
    selectedBranch: null,
    projects: [],
    branches: [],
    variables: {},
    variableMaps: [],
    currentVariableMap: null
};

// Simple encryption for localStorage tokens
// Uses browser fingerprint as encryption key for basic obfuscation
const Crypto = {
    // Generate a consistent key based on browser characteristics
    getKey() {
        const fingerprint = [
            navigator.userAgent,
            navigator.language,
            screen.colorDepth,
            screen.width + 'x' + screen.height,
            new Date().getTimezoneOffset()
        ].join('|');

        // Simple hash of fingerprint
        let hash = 0;
        for (let i = 0; i < fingerprint.length; i++) {
            const char = fingerprint.charCodeAt(i);
            hash = ((hash << 5) - hash) + char;
            hash = hash & hash; // Convert to 32bit integer
        }
        return Math.abs(hash).toString();
    },

    // XOR-based encryption/decryption (symmetric)
    encrypt(text) {
        const key = this.getKey();
        let result = '';
        for (let i = 0; i < text.length; i++) {
            const charCode = text.charCodeAt(i) ^ key.charCodeAt(i % key.length);
            result += String.fromCharCode(charCode);
        }
        // Base64 encode to make it storage-safe
        return btoa(result);
    },

    decrypt(encoded) {
        try {
            const text = atob(encoded);
            const key = this.getKey();
            let result = '';
            for (let i = 0; i < text.length; i++) {
                const charCode = text.charCodeAt(i) ^ key.charCodeAt(i % key.length);
                result += String.fromCharCode(charCode);
            }
            return result;
        } catch (e) {
            return null; // Invalid encoded data
        }
    }
};

// Initialize application
document.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    checkAuthentication();
});

// Setup event listeners
function setupEventListeners() {
    document.getElementById('saveTokenButton').addEventListener('click', saveToken);
    document.getElementById('clearTokenButton').addEventListener('click', clearToken);
    document.getElementById('projectSearch').addEventListener('input', filterProjects);
    document.getElementById('branchSelect').addEventListener('change', handleBranchSelection);
    document.getElementById('triggerButton').addEventListener('click', triggerPipeline);
    document.getElementById('closeRecentProjects').addEventListener('click', closeRecentProjects);
    document.getElementById('addVariableButton').addEventListener('click', addVariable);
    document.getElementById('variableMapSelect').addEventListener('change', handleVariableMapSelection);

    // Allow Enter key to save token
    document.getElementById('tokenInput').addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            saveToken();
        }
    });
}

// Token Management Functions
function saveToken() {
    const tokenInput = document.getElementById('tokenInput');
    const rememberToken = document.getElementById('rememberToken');
    const token = tokenInput.value.trim();

    if (!token) {
        return;
    }

    state.accessToken = token;

    // Store in localStorage (encrypted) if remember is checked, otherwise sessionStorage (plain)
    if (rememberToken.checked) {
        const encrypted = Crypto.encrypt(token);
        localStorage.setItem('gitlab_token', encrypted);
    } else {
        sessionStorage.setItem('gitlab_token', token);
    }

    // Clear the input
    tokenInput.value = '';

    fetchCurrentUser();
}

function checkAuthentication() {
    // Check localStorage first (decrypt), then sessionStorage (plain)
    let token = null;
    const encryptedToken = localStorage.getItem('gitlab_token');
    const sessionToken = sessionStorage.getItem('gitlab_token');

    if (encryptedToken) {
        // Decrypt token from localStorage
        token = Crypto.decrypt(encryptedToken);
        if (!token) {
            // Decryption failed - clear corrupted token
            localStorage.removeItem('gitlab_token');
        } else {
            document.getElementById('rememberToken').checked = true;
        }
    }

    if (!token && sessionToken) {
        // Use session token (not encrypted)
        token = sessionToken;
    }

    if (token) {
        state.accessToken = token;
        fetchCurrentUser();
    }
}

function clearToken() {
    state.accessToken = null;
    state.currentUser = null;
    localStorage.removeItem('gitlab_token');
    sessionStorage.removeItem('gitlab_token');
    localStorage.setItem('recentProjectsClosed', 'false');

    document.getElementById('tokenInputSection').style.display = 'block';
    document.getElementById('loggedInSection').style.display = 'none';
    document.getElementById('appSection').style.display = 'none';
    document.getElementById('rememberToken').checked = false;
}

// GitLab API Functions
async function gitlabAPI(endpoint) {
    const response = await fetch(`${CONFIG.gitlabUrl}/api/v4${endpoint}`, {
        headers: {
            'Authorization': `Bearer ${state.accessToken}`
        }
    });

    if (!response.ok) {
        throw new Error(`API Error: ${response.status} ${response.statusText}`);
    }

    return response.json();
}

async function fetchCurrentUser() {
    try {
        const user = await gitlabAPI('/user');
        state.currentUser = user;

        document.getElementById('username').textContent = user.username;
        document.getElementById('tokenInputSection').style.display = 'none';
        document.getElementById('loggedInSection').style.display = 'block';
        document.getElementById('appSection').style.display = 'block';

        loadRecentProjects();
        loadConfiguredProjects();
    } catch (error) {
        clearToken();
    }
}

function loadConfiguredProjects() {
    // No longer loading from CONFIG.projects - just show the search hint
    state.projects = [];

    const projectList = document.getElementById('projectList');
    projectList.innerHTML = '<p class="has-text-grey-light">Enter a GitLab URL, Project ID, or search term above</p>';
}

function renderProjects(projects, heading = null) {
    const projectList = document.getElementById('projectList');
    projectList.innerHTML = '';

    if (heading) {
        const headingEl = document.createElement('h3');
        headingEl.className = 'subtitle is-6 has-text-grey';
        headingEl.textContent = heading;
        projectList.appendChild(headingEl);
    }

    if (projects.length === 0) {
        projectList.innerHTML += '<p class="has-text-grey">No projects found</p>';
        return;
    }

    projects.forEach(project => {
        const projectCard = document.createElement('div');
        projectCard.className = 'project-card box';

        const badge = project.isConfigured ? '<span class="tag is-info is-light">Configured</span>' : '';

        projectCard.innerHTML = `
            <div class="is-flex is-justify-content-space-between is-align-items-start">
                <div>
                    <div class="project-name">${project.name}</div>
                    <div class="project-path has-text-grey-light">${project.path_with_namespace || ''}</div>
                    <div class="project-id has-text-grey-light">ID: ${project.id}</div>
                </div>
                ${badge}
            </div>
        `;
        projectCard.addEventListener('click', () => selectProject(project));
        projectList.appendChild(projectCard);
    });
}

// Recent Projects Management
function loadRecentProjects() {
    const recentSection = document.getElementById('recentProjectsSection');
    const recentList = document.getElementById('recentProjectsList');

    const recent = getRecentProjects();

    if (recent.length === 0) {
        recentSection.style.display = 'none';
        return;
    }

    // Check if section was manually closed
    const wasClosed = localStorage.getItem('recentProjectsClosed') === 'true';
    if (wasClosed) {
        recentSection.style.display = 'none';
        return;
    }

    recentSection.style.display = 'block';
    recentList.innerHTML = '';

    recent.forEach(project => {
        const projectCard = document.createElement('div');
        projectCard.className = 'recent-project-card';
        projectCard.innerHTML = `
            <div class="project-name">${project.name}</div>
            <div class="project-path has-text-grey-light">${project.path_with_namespace || ''}</div>
        `;
        projectCard.addEventListener('click', () => selectProject(project));
        recentList.appendChild(projectCard);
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
    let recent = getRecentProjects();

    // Remove if already exists
    recent = recent.filter(p => p.id !== project.id);

    // Add to front
    recent.unshift({
        id: project.id,
        name: project.name,
        path_with_namespace: project.path_with_namespace,
        isConfigured: hasApplicableVariableMaps(project)
    });

    // Keep only 3 most recent
    recent = recent.slice(0, 3);

    localStorage.setItem('recentProjects', JSON.stringify(recent));

    // Reload the recent projects display
    loadRecentProjects();
}

function closeRecentProjects() {
    document.getElementById('recentProjectsSection').style.display = 'none';
    localStorage.setItem('recentProjectsClosed', 'true');
}

let searchTimeout = null;

async function filterProjects(event) {
    const searchTerm = event.target.value.trim();
    const loadingIcon = document.getElementById('searchLoadingIcon');

    // Clear previous timeout
    if (searchTimeout) {
        clearTimeout(searchTimeout);
    }

    // If empty, show configured projects
    if (!searchTerm) {
        loadingIcon.style.display = 'none';
        loadConfiguredProjects();
        return;
    }

    // Check if it's a GitLab URL
    const urlMatch = searchTerm.match(/gitlab[^\/]*\/(.+?)(?:\/|$)/);
    if (urlMatch) {
        const projectPath = urlMatch[1].replace(/\/$/, '');
        loadingIcon.style.display = 'block';

        try {
            const project = await gitlabAPI(`/projects/${encodeURIComponent(projectPath)}`);
            loadingIcon.style.display = 'none';

            const projectData = {
                id: project.id,
                name: project.name,
                path_with_namespace: project.path_with_namespace,
                isConfigured: hasApplicableVariableMaps(project)
            };

            renderProjects([projectData], 'Project from URL');
        } catch (error) {
            loadingIcon.style.display = 'none';
            loadConfiguredProjects();
        }
        return;
    }

    // Check if it's a numeric project ID
    if (/^\d+$/.test(searchTerm)) {
        loadingIcon.style.display = 'block';

        try {
            const project = await gitlabAPI(`/projects/${searchTerm}`);
            loadingIcon.style.display = 'none';

            const projectData = {
                id: project.id,
                name: project.name,
                path_with_namespace: project.path_with_namespace,
                isConfigured: hasApplicableVariableMaps(project)
            };

            renderProjects([projectData], 'Project by ID');
        } catch (error) {
            loadingIcon.style.display = 'none';
            loadConfiguredProjects();
        }
        return;
    }

    // Otherwise, treat as search term - debounce API calls
    searchTimeout = setTimeout(async () => {
        loadingIcon.style.display = 'block';

        try {
            // Search projects via GitLab API
            const projects = await gitlabAPI(`/projects?search=${encodeURIComponent(searchTerm)}&membership=true&per_page=20`);
            loadingIcon.style.display = 'none';

            // Check which projects have applicable variable maps
            const enhancedProjects = projects.map(project => ({
                id: project.id,
                name: project.name,
                path_with_namespace: project.path_with_namespace,
                isConfigured: hasApplicableVariableMaps(project)
            }));

            renderProjects(enhancedProjects, `Search Results for "${searchTerm}"`);
        } catch (error) {
            loadingIcon.style.display = 'none';
            loadConfiguredProjects();
        }
    }, 500); // 500ms debounce
}

async function selectProject(project) {
    state.selectedProject = project;
    state.selectedBranch = null;
    state.variableMaps = getApplicableVariableMaps(project);

    // Load saved variables for this project, or start empty
    const savedVariables = loadProjectVariables(project.id);
    state.variables = savedVariables || {};

    // Highlight selected project
    document.querySelectorAll('.project-card').forEach(card => {
        card.classList.remove('is-selected');
    });
    document.querySelectorAll('.recent-project-card').forEach(card => {
        card.classList.remove('is-selected');
    });
    event.target.closest('.project-card, .recent-project-card').classList.add('is-selected');

    // Update project name labels
    document.getElementById('branchProjectName').textContent = project.name;
    document.getElementById('variablesProjectName').textContent = project.name;

    // Add to recent projects
    addToRecentProjects(project);

    try {
        await fetchBranches(project.id);

        // Populate variable map dropdown
        populateVariableMapDropdown();

        // Render variables (either loaded or empty)
        renderVariables();

        document.getElementById('branchSection').style.display = 'block';
        document.getElementById('variablesSection').style.display = 'block';

        // Don't hide trigger section here - let handleBranchSelection control it

        // Clear previous pipeline result
        document.getElementById('pipelineResult').style.display = 'none';

        // Scroll to variables section
        setTimeout(() => {
            document.getElementById('variablesSection').scrollIntoView({
                behavior: 'smooth',
                block: 'start'
            });
        }, 100);
    } catch (error) {
        // Error handling - branches will show error state
    }
}

function getApplicableVariableMaps(project) {
    if (!CONFIG.variable_maps) return [];

    return CONFIG.variable_maps.filter(map => {
        if (map.scope === 'global') {
            return true;
        } else if (map.scope === 'project') {
            return project.id.toString() === map.scope_detail.toString();
        } else if (map.scope === 'group') {
            // Check if project path contains the group name
            return project.path_with_namespace &&
                   project.path_with_namespace.toLowerCase().includes(map.scope_detail.toLowerCase());
        }
        return false;
    });
}

function hasApplicableVariableMaps(project) {
    return getApplicableVariableMaps(project).length > 0;
}

async function fetchBranches(projectId) {
    const branchSelect = document.getElementById('branchSelect');
    branchSelect.innerHTML = '<option value="">Loading branches...</option>';

    try {
        // Fetch project details to get default branch
        const project = await gitlabAPI(`/projects/${projectId}`);
        const defaultBranch = project.default_branch;

        // Fetch branches
        const branches = await gitlabAPI(`/projects/${projectId}/repository/branches`);
        state.branches = branches;

        branchSelect.innerHTML = '<option value="">Select a branch...</option>';
        branches.forEach(branch => {
            const option = document.createElement('option');
            option.value = branch.name;
            option.textContent = branch.name;
            // Select the default branch
            if (branch.name === defaultBranch) {
                option.selected = true;
            }
            branchSelect.appendChild(option);
        });

        // Auto-select if default branch is chosen
        if (branchSelect.value) {
            handleBranchSelection();
        }
    } catch (error) {
        branchSelect.innerHTML = '<option value="">Error loading branches</option>';
        throw error;
    }
}

function handleBranchSelection() {
    const branchSelect = document.getElementById('branchSelect');
    state.selectedBranch = branchSelect.value;

    if (state.selectedBranch) {
        document.getElementById('triggerSection').style.display = 'block';

        // Clear previous pipeline result
        document.getElementById('pipelineResult').style.display = 'none';
    } else {
        document.getElementById('triggerSection').style.display = 'none';
    }
}

function renderVariables() {
    const variablesList = document.getElementById('variablesList');
    variablesList.innerHTML = '';

    // Track which variables have dropdown options from the current map
    const variableOptions = {};
    if (state.currentVariableMap) {
        Object.entries(state.currentVariableMap.variables).forEach(([key, value]) => {
            if (Array.isArray(value)) {
                variableOptions[key] = value;
            }
        });
    }

    // Render all variables
    Object.entries(state.variables).forEach(([key, value]) => {
        renderVariableField(key, value, variableOptions[key] || null, variablesList);
    });
}

function renderVariableField(key, value, options, container) {
    const field = document.createElement('div');
    field.className = 'field has-addons mb-2';

    // Build the value input - either dropdown or text input
    let valueControl;
    if (options && options.length > 0) {
        // Dropdown for array options
        const optionsHtml = options.map(opt =>
            `<option value="${opt}" ${opt === value ? 'selected' : ''}>${opt}</option>`
        ).join('');

        valueControl = `
            <div class="control variable-value-control">
                <div class="select is-fullwidth">
                    <select class="variable-value" data-var-key="${key}">
                        ${optionsHtml}
                    </select>
                </div>
            </div>
        `;
    } else {
        // Text input
        valueControl = `
            <div class="control variable-value-control">
                <input class="input variable-value" type="text"
                       data-var-key="${key}"
                       value="${value || ''}"
                       placeholder="Variable value">
            </div>
        `;
    }

    field.innerHTML = `
        <div class="control variable-key-control">
            <input class="input variable-key" type="text"
                   data-original-key="${key}"
                   value="${key}"
                   placeholder="Variable name">
        </div>
        ${valueControl}
        <div class="control">
            <button class="button is-danger" data-var-key="${key}">
                <span class="icon">
                    <i class="fas fa-trash"></i>
                </span>
            </button>
        </div>
    `;
    container.appendChild(field);

    // Handle value changes
    const valueInput = field.querySelector('.variable-value');
    valueInput.addEventListener('change', (e) => {
        const currentKey = e.target.getAttribute('data-var-key');
        state.variables[currentKey] = e.target.value;
    });
    valueInput.addEventListener('input', (e) => {
        const currentKey = e.target.getAttribute('data-var-key');
        state.variables[currentKey] = e.target.value;
    });

    // Handle key changes (renaming)
    const keyInput = field.querySelector('.variable-key');
    const deleteButton = field.querySelector('.button.is-danger');

    keyInput.addEventListener('blur', (e) => {
        const oldKey = e.target.getAttribute('data-original-key');
        const newKey = e.target.value.trim();

        if (newKey && newKey !== oldKey) {
            // Check if new key already exists
            if (state.variables.hasOwnProperty(newKey) && newKey !== oldKey) {
                e.target.value = oldKey; // Revert
                return;
            }

            // Rename the variable
            state.variables[newKey] = state.variables[oldKey];
            delete state.variables[oldKey];

            // Update data attributes
            e.target.setAttribute('data-original-key', newKey);
            valueInput.setAttribute('data-var-key', newKey);
            deleteButton.setAttribute('data-var-key', newKey);
        } else if (!newKey) {
            e.target.value = oldKey; // Revert if empty
        }
    });

    // Handle delete
    deleteButton.addEventListener('click', () => {
        const keyToDelete = deleteButton.getAttribute('data-var-key');
        delete state.variables[keyToDelete];
        renderVariables();
    });
}

function addVariable() {
    // Generate unique key name
    let counter = 1;
    let newKey = 'NEW_VARIABLE';

    while (state.variables.hasOwnProperty(newKey)) {
        newKey = `NEW_VARIABLE_${counter}`;
        counter++;
    }

    state.variables[newKey] = '';
    renderVariables();

    // Focus on the newly added variable's key input
    setTimeout(() => {
        const lastKeyInput = document.querySelector('#variablesList .field:last-child .variable-key');
        if (lastKeyInput) {
            lastKeyInput.select();
        }
    }, 0);
}

function populateVariableMapDropdown() {
    const selector = document.getElementById('variableMapSelector');
    const select = document.getElementById('variableMapSelect');

    if (!state.variableMaps || state.variableMaps.length === 0) {
        selector.style.display = 'none';
        return;
    }

    selector.style.display = 'block';
    select.innerHTML = '<option value="">Select a configuration...</option>';

    state.variableMaps.forEach((map, index) => {
        const option = document.createElement('option');
        option.value = index;
        option.textContent = map.label;
        select.appendChild(option);
    });
}

function handleVariableMapSelection(event) {
    const selectedIndex = event.target.value;

    if (selectedIndex === '') {
        // Clear variables
        state.variables = {};
        state.currentVariableMap = null;
        renderVariables();
        return;
    }

    const selectedMap = state.variableMaps[selectedIndex];
    state.currentVariableMap = selectedMap;

    // Populate variables from selected map
    state.variables = {};
    Object.entries(selectedMap.variables).forEach(([key, value]) => {
        // If value is an array, use the first value as default
        state.variables[key] = Array.isArray(value) ? value[0] : value;
    });

    renderVariables();
}

async function triggerPipeline() {
    if (!state.selectedProject || !state.selectedBranch) {
        return;
    }

    const triggerButton = document.getElementById('triggerButton');
    const originalText = triggerButton.innerHTML;
    const pipelineResult = document.getElementById('pipelineResult');

    triggerButton.classList.add('is-loading');
    triggerButton.disabled = true;
    pipelineResult.style.display = 'none';

    try {
        // Prepare variables for API
        const variables = Object.entries(state.variables).map(([key, value]) => ({
            key: key,
            value: value,
            variable_type: 'env_var'
        }));

        const response = await fetch(
            `${CONFIG.gitlabUrl}/api/v4/projects/${state.selectedProject.id}/pipeline`,
            {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${state.accessToken}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    ref: state.selectedBranch,
                    variables: variables
                })
            }
        );

        if (!response.ok) {
            let errorMessage = `HTTP ${response.status}`;
            try {
                const errorData = await response.json();
                if (errorData.message) {
                    // Check if message is an object with nested errors
                    if (typeof errorData.message === 'object') {
                        // Handle nested error structure like {base: ["error1", "error2"]}
                        const errors = [];
                        for (const [key, value] of Object.entries(errorData.message)) {
                            if (Array.isArray(value)) {
                                errors.push(...value);
                            } else {
                                errors.push(value);
                            }
                        }
                        errorMessage = errors.join(', ');
                    } else {
                        errorMessage = errorData.message;
                    }
                } else if (errorData.error) {
                    errorMessage = errorData.error;
                } else {
                    errorMessage = JSON.stringify(errorData);
                }
            } catch (e) {
                // If JSON parsing fails, use status text
                errorMessage = `${response.status} ${response.statusText}`;
            }
            throw new Error(errorMessage);
        }

        const pipeline = await response.json();

        // Save variables for this project (but not the branch)
        saveProjectVariables(state.selectedProject.id, state.variables);

        // Reset button
        triggerButton.classList.remove('is-loading');
        triggerButton.disabled = false;

        // Show success result with link
        pipelineResult.style.display = 'block';
        pipelineResult.innerHTML = `
            <div class="notification is-success">
                <p class="mb-2"><strong>Pipeline launched successfully!</strong></p>
                <p>
                    <a href="${pipeline.web_url}" target="_blank" class="button is-success is-light">
                        <span class="icon">
                            <i class="fas fa-external-link-alt"></i>
                        </span>
                        <span>View Pipeline #${pipeline.id}</span>
                    </a>
                </p>
            </div>
        `;

    } catch (error) {
        triggerButton.classList.remove('is-loading');
        triggerButton.disabled = false;

        // Show error result
        pipelineResult.style.display = 'block';
        const errorMsg = error.message || String(error);
        pipelineResult.innerHTML = `
            <div class="notification is-danger">
                <p><strong>Failed to launch pipeline:</strong></p>
                <p>${errorMsg}</p>
            </div>
        `;
    }
}

// Project Variables Storage
function saveProjectVariables(projectId, variables) {
    const key = `project_vars_${projectId}`;
    localStorage.setItem(key, JSON.stringify(variables));
}

function loadProjectVariables(projectId) {
    const key = `project_vars_${projectId}`;
    const saved = localStorage.getItem(key);

    if (!saved) return null;

    try {
        return JSON.parse(saved);
    } catch (e) {
        return null;
    }
}

