import $ from 'jquery';
import { state } from './state.js';
import { Crypto } from './crypto.js';
import { store, sessionToken } from './storage.js';
import { oauthEnabled, startLogin, completeLoginIfReturning, restoreSession, endSession } from './oauth.js';
import { gitlabAPI } from './api.js';
import { byId, on, show, hide } from './dom.js';
import { showUserBadge, hideUserBadge } from './user-badge.js';

// CONFIG is a runtime global provided by public/config.js.

// What the rest of the app does when the user logs in or out (switching tabs,
// loading recent projects, ...). Provided by main.js so this module does not
// need to know about the other tabs.
let hooks = { onLogin() {}, onLogout() {} };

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

export function initAuth({ onLogin, onLogout } = {}) {
    hooks = { onLogin: onLogin || (() => {}), onLogout: onLogout || (() => {}) };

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

    if (oauthEnabled()) {
        // Sign in with GitLab is the main path; the PAT form stays available
        // behind a link.
        show('oauthLoginButton', 'inline-block');
        show('patToggle', 'inline-block');
        hide('tokenField');
        hide('saveTokenButton');
        on('oauthLoginButton', 'click', signInWithGitLab);
        on('patToggle', 'click', (e) => {
            e.preventDefault();
            hide('patToggle');
            show('tokenField');
            show('saveTokenButton', 'inline-block');
            byId('tokenInput').focus();
        });
    }

    updateCreateLink();
}

// Validates and applies the GitLab URL typed on the login page (only when
// config.js does not define one). Returns false and flags the field if invalid.
function applyGitlabUrlInput() {
    if (!urlFromUserInput) return true;
    const url = normalizeUrl(byId('gitlabUrlInput').value);
    if (!url) {
        byId('gitlabUrlField').classList.add('error');
        byId('gitlabUrlInput').focus();
        return false;
    }
    CONFIG.gitlabUrl = url;
    store.set('gitlabUrl', url);
    return true;
}

async function signInWithGitLab() {
    if (!applyGitlabUrlInput()) return;
    try {
        await startLogin(byId('rememberToken').checked);
    } catch (error) {
        showTokenError(`Could not start sign-in: ${error.message}`);
    }
}

const DEFAULT_TOKEN_ERROR = 'Token is invalid or has expired. Check that it has api scope.';

function showTokenError(message = DEFAULT_TOKEN_ERROR) {
    byId('tokenErrorText').textContent = message;
    byId('tokenError').style.display = 'block';
}

function saveToken() {
    const tokenInput = byId('tokenInput');
    const token = tokenInput.value.trim();
    if (!token) return;

    if (!applyGitlabUrlInput()) return;

    // A PAT replaces any OAuth sign-in.
    endSession();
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

export async function checkAuthentication() {
    if (oauthEnabled()) {
        // Back from GitLab's authorize page?
        try {
            if (await completeLoginIfReturning()) {
                if ($('#rememberToken').length && store.get('oauth')) {
                    $('#rememberToken').parent('.ui.checkbox').checkbox('set checked');
                }
                fetchCurrentUser(true);
                return;
            }
        } catch (error) {
            showTokenError(`Sign-in failed: ${error.message}`);
            return;
        }
    }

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
        return;
    }

    // No PAT: continue an OAuth session, from this tab or a remembered refresh token.
    if (!token && oauthEnabled() && CONFIG.gitlabUrl) {
        try {
            const restored = await restoreSession();
            if (restored) {
                if (restored.remember) {
                    $('#rememberToken').parent('.ui.checkbox').checkbox('set checked');
                }
                fetchCurrentUser();
            }
        } catch {
            endSession();
        }
    }
}

function clearToken() {
    state.accessToken = null;
    state.currentUser = null;
    store.remove('token');
    sessionToken.clear();
    endSession();
    store.set('recentProjectsClosed', false);

    hideUserBadge();
    show('tokenInputSection');
    hide('loggedInSection');
    $('#rememberToken').parent('.ui.checkbox').checkbox('set unchecked');
    hooks.onLogout();
}

async function fetchCurrentUser(showError = false) {
    try {
        const user = await gitlabAPI('/user');
        state.currentUser = user;

        byId('username').textContent = user.username;
        showUserBadge(user);
        hide('tokenInputSection');
        show('loggedInSection');
        hooks.onLogin();
    } catch (error) {
        clearToken();
        if (showError) {
            showTokenError();
        }
    }
}
