import $ from 'jquery';
import { state } from './state.js';
import { Crypto } from './crypto.js';
import { store, sessionToken } from './storage.js';
import { gitlabAPI } from './api.js';
import { switchTab } from './ui.js';
import { loadRecentProjects } from './projects.js';
import { byId, on, show, hide } from './dom.js';

// CONFIG is a runtime global provided by public/config.js.

// When config.js has no gitlabUrl, the user supplies it on the token page.
// It is remembered in storage and written back into CONFIG.gitlabUrl,
// which the rest of the app reads on every request.
const urlFromUserInput = !CONFIG.gitlabUrl;

function normalizeUrl(value) {
    const url = value.trim().replace(/\/+$/, '');
    return /^https?:\/\/[^\s/]+/i.test(url) ? url : null;
}

function updateCreateLink() {
    byId('tokenCreateLink').href = CONFIG.gitlabUrl
        ? `${CONFIG.gitlabUrl}/-/profile/personal_access_tokens`
        : '#';
}

export function initAuth() {
    on('saveTokenButton', 'click', saveToken);
    on('clearTokenButton', 'click', clearToken);
    on('tokenInput', 'keypress', (e) => {
        if (e.key === 'Enter') saveToken();
    });

    if (urlFromUserInput) {
        const saved = store.get('gitlabUrl');
        if (saved) {
            CONFIG.gitlabUrl = saved;
            byId('gitlabUrlInput').value = saved;
        }
        show('gitlabUrlField');
        on('gitlabUrlInput', 'input', () => {
            const url = normalizeUrl(byId('gitlabUrlInput').value);
            if (url) byId('gitlabUrlField').classList.remove('error');
            CONFIG.gitlabUrl = url || undefined;
            updateCreateLink();
        });
        on('gitlabUrlInput', 'keypress', (e) => {
            if (e.key === 'Enter') saveToken();
        });
    }

    updateCreateLink();
}

function saveToken() {
    const tokenInput = byId('tokenInput');
    const token = tokenInput.value.trim();
    if (!token) return;

    if (urlFromUserInput) {
        const url = normalizeUrl(byId('gitlabUrlInput').value);
        if (!url) {
            byId('gitlabUrlField').classList.add('error');
            byId('gitlabUrlInput').focus();
            return;
        }
        CONFIG.gitlabUrl = url;
        store.set('gitlabUrl', url);
    }

    state.accessToken = token;

    // Keep the token in exactly one place, so unchecking "Remember token"
    // also drops a previously remembered one.
    if (byId('rememberToken').checked) {
        store.set('token', Crypto.encrypt(token));
        sessionToken.clear();
    } else {
        sessionToken.set(token);
        store.remove('token');
    }

    tokenInput.value = '';
    byId('tokenError').style.display = 'none';
    fetchCurrentUser(true);
}

export function checkAuthentication() {
    let token = null;
    const encryptedToken = store.get('token');
    const sessionValue = sessionToken.get();

    if (encryptedToken) {
        token = Crypto.decrypt(encryptedToken);
        if (!token) {
            store.remove('token');
        } else {
            $('#rememberToken').parent('.ui.checkbox').checkbox('set checked');
        }
    }

    if (!token && sessionValue) token = sessionValue;

    // A stored token is useless without a GitLab URL to send it to.
    if (token && CONFIG.gitlabUrl) {
        state.accessToken = token;
        fetchCurrentUser();
    }
}

function clearToken() {
    state.accessToken = null;
    state.currentUser = null;
    store.remove('token');
    sessionToken.clear();
    store.set('recentProjectsClosed', false);

    hideUserBadge();
    show('tokenInputSection');
    hide('loggedInSection');
    $('#rememberToken').parent('.ui.checkbox').checkbox('set unchecked');
    ['pipelineTab', 'infoTab'].forEach(id => byId(id).classList.add('disabled'));
    switchTab('auth');
}

// Top-right badge: avatar (falls back to an icon if it can't be loaded, e.g.
// when the instance only serves avatars to logged-in browser sessions) + name.
function showUserBadge(user) {
    const badge = byId('userBadge');
    const img = byId('userAvatar');
    const fallback = byId('userAvatarFallback');

    byId('userDisplayName').textContent = user.name || user.username;
    badge.title = `${user.name || ''} (@${user.username})`.trim();
    badge.href = user.web_url || '#';
    badge.style.display = 'inline-flex';

    img.style.display = 'none';
    fallback.style.display = '';
    if (user.avatar_url) {
        img.onload = () => {
            img.style.display = '';
            fallback.style.display = 'none';
        };
        img.onerror = () => {
            img.style.display = 'none';
            fallback.style.display = '';
        };
        img.src = user.avatar_url;
    }
}

function hideUserBadge() {
    hide('userBadge');
    byId('userAvatar').removeAttribute('src');
}

async function fetchCurrentUser(showError = false) {
    try {
        const user = await gitlabAPI('/user');
        state.currentUser = user;

        byId('username').textContent = user.username;
        showUserBadge(user);
        hide('tokenInputSection');
        show('loggedInSection');
        ['pipelineTab', 'infoTab'].forEach(id => byId(id).classList.remove('disabled'));
        switchTab('pipeline');

        loadRecentProjects();
    } catch (error) {
        clearToken();
        if (showError) {
            byId('tokenError').style.display = 'block';
        }
    }
}
