import { state } from './state.js';
import { store, sessionOAuth } from './storage.js';
import { Crypto } from './crypto.js';

// GitLab OAuth 2 authorization-code flow with PKCE (no client secret, so it is
// safe in a browser). The token acts as the signed-in user with the `api`
// scope. Access tokens are short-lived and renewed with a refresh token.
//
// CONFIG is a runtime global provided by public/config.js. Sign-in is offered
// when CONFIG.oauthClientId is set (the Application ID of a non-confidential
// GitLab application whose redirect URI is this page's URL).

const PENDING_KEY = 'no-server-gitlab-tools:oauth-pending';
const EXPIRY_MARGIN_MS = 60 * 1000;
const DEFAULT_LIFETIME_S = 7200;

// { accessToken, refreshToken, expiresAt, remember } for the signed-in user,
// or null when signed in with a personal access token / not signed in.
let session = null;
let refreshing = null;

export function oauthEnabled() {
    return Boolean(CONFIG.oauthClientId);
}

// Must match a Redirect URI registered on the GitLab application exactly.
export function redirectUri() {
    return location.origin + location.pathname.replace(/index\.html$/, '');
}

function base64url(buffer) {
    return btoa(String.fromCharCode(...new Uint8Array(buffer)))
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomString(bytes) {
    const array = new Uint8Array(bytes);
    crypto.getRandomValues(array);
    return base64url(array);
}

async function codeChallenge(verifier) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    return base64url(digest);
}

async function requestToken(params) {
    const response = await fetch(`${CONFIG.gitlabUrl}/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: CONFIG.oauthClientId, ...params }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data.error_description || data.error || `HTTP ${response.status}`);
    }
    return data;
}

function persist(tokens, remember) {
    session = {
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresAt: Date.now() + (tokens.expires_in ?? DEFAULT_LIFETIME_S) * 1000,
        remember,
    };
    state.accessToken = session.accessToken;
    // Tab-lifetime copy. The access token is never written to localStorage;
    // "remember" keeps only the (obfuscated) refresh token there.
    sessionOAuth.set(session);
    if (remember && session.refreshToken) {
        store.set('oauth', { refreshToken: Crypto.encrypt(session.refreshToken) });
    } else {
        store.remove('oauth');
    }
}

// Step 1: send the user to GitLab to authorize this page.
export async function startLogin(remember) {
    const verifier = randomString(48);
    const stateValue = randomString(16);
    sessionStorage.setItem(PENDING_KEY, JSON.stringify({
        verifier, state: stateValue, remember, gitlabUrl: CONFIG.gitlabUrl,
    }));
    const params = new URLSearchParams({
        client_id: CONFIG.oauthClientId,
        redirect_uri: redirectUri(),
        response_type: 'code',
        scope: 'api',
        state: stateValue,
        code_challenge: await codeChallenge(verifier),
        code_challenge_method: 'S256',
    });
    location.assign(`${CONFIG.gitlabUrl}/oauth/authorize?${params}`);
}

// Step 2: GitLab sends the user back with ?code=...&state=... (or ?error=...).
// Returns true when a sign-in was completed, false when this is a normal page
// load. Throws with a readable message when the sign-in failed.
export async function completeLoginIfReturning() {
    const params = new URLSearchParams(location.search);
    if (!params.has('state') || !(params.has('code') || params.has('error'))) return false;

    // Drop the one-time parameters from the address bar straight away.
    history.replaceState(null, '', redirectUri() + location.hash);

    let pending = null;
    try {
        pending = JSON.parse(sessionStorage.getItem(PENDING_KEY));
    } catch { /* treated as missing below */ }
    sessionStorage.removeItem(PENDING_KEY);

    if (!pending || pending.state !== params.get('state')) {
        throw new Error('The sign-in was not started in this tab, or it expired. Please try again.');
    }
    if (params.has('error')) {
        throw new Error(params.get('error_description') || params.get('error'));
    }

    if (!CONFIG.gitlabUrl) CONFIG.gitlabUrl = pending.gitlabUrl;
    const tokens = await requestToken({
        grant_type: 'authorization_code',
        code: params.get('code'),
        redirect_uri: redirectUri(),
        code_verifier: pending.verifier,
    });
    persist(tokens, pending.remember);
    return true;
}

async function doRefresh() {
    if (!session?.refreshToken) throw new Error('Session expired. Please sign in again.');
    let tokens;
    try {
        tokens = await requestToken({
            grant_type: 'refresh_token',
            refresh_token: session.refreshToken,
            redirect_uri: redirectUri(),
        });
    } catch (error) {
        // GitLab rotates refresh tokens. Another tab may already have used ours
        // and stored the new one, so try that once before giving up.
        const stored = store.get('oauth');
        const other = stored && Crypto.decrypt(stored.refreshToken);
        if (!other || other === session.refreshToken) throw error;
        tokens = await requestToken({
            grant_type: 'refresh_token',
            refresh_token: other,
            redirect_uri: redirectUri(),
        });
    }
    persist(tokens, session.remember);
}

function refresh() {
    if (!refreshing) {
        refreshing = doRefresh().finally(() => { refreshing = null; });
    }
    return refreshing;
}

// Called before every API request: renews the access token shortly before it
// expires. Returns the token to send (PAT sessions just return it as is).
export async function getValidToken() {
    if (session && session.expiresAt - Date.now() < EXPIRY_MARGIN_MS) {
        await refresh();
    }
    return state.accessToken;
}

// Page load: continue a signed-in session from this tab, or from a remembered
// refresh token. Returns { remember } or null when there is nothing to restore.
export async function restoreSession() {
    const saved = sessionOAuth.get();
    if (saved) {
        session = saved;
        if (session.expiresAt - Date.now() < EXPIRY_MARGIN_MS) {
            await refresh();
        } else {
            state.accessToken = session.accessToken;
        }
        return { remember: Boolean(session.remember) };
    }

    const stored = store.get('oauth');
    const refreshToken = stored && Crypto.decrypt(stored.refreshToken);
    if (!refreshToken) {
        if (stored) store.remove('oauth');
        return null;
    }
    session = { refreshToken, remember: true, expiresAt: 0 };
    await refresh();
    return { remember: true };
}

// Sign out: forget the session everywhere and revoke it on GitLab (best effort).
export function endSession() {
    const token = session?.refreshToken || session?.accessToken;
    session = null;
    sessionOAuth.clear();
    store.remove('oauth');
    if (token && oauthEnabled() && CONFIG.gitlabUrl) {
        fetch(`${CONFIG.gitlabUrl}/oauth/revoke`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ client_id: CONFIG.oauthClientId, token }),
        }).catch(() => {});
    }
}
