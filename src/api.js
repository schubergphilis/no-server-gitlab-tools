import { getValidToken } from './oauth.js';

// GitLab API base: `${CONFIG.gitlabUrl}/api/v4`, Bearer-token auth.
// CONFIG is a runtime global provided by public/config.js (not bundled).

// The one place that builds an API request (URL, auth header, token refresh).
// Returns the Response without throwing on non-2xx, so callers that need
// GitLab's error body can read it. `body`, when given, is sent as JSON.
export async function gitlabRequest(method, endpoint, body) {
    const headers = { 'Authorization': `Bearer ${await getValidToken()}` };
    const options = { method, headers };
    if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
        options.body = JSON.stringify(body);
    }
    return fetch(`${CONFIG.gitlabUrl}/api/v4${endpoint}`, options);
}

// GET helper: returns parsed JSON, throws on non-2xx responses.
export async function gitlabAPI(endpoint) {
    const response = await gitlabRequest('GET', endpoint);

    if (!response.ok) {
        throw new Error(`API Error: ${response.status} ${response.statusText}`);
    }

    return response.json();
}

// Pages through a list endpoint until all items are collected.
// `endpoint` must not already contain page/per_page params.
export async function gitlabAPIAll(endpoint) {
    const perPage = 100;
    const sep = endpoint.includes('?') ? '&' : '?';
    const all = [];
    for (let page = 1; ; page++) {
        const batch = await gitlabAPI(`${endpoint}${sep}per_page=${perPage}&page=${page}`);
        all.push(...batch);
        if (batch.length < perPage) break;
    }
    return all;
}

// Readable message from a failed (non-2xx) response and its parsed JSON body.
export function parseApiError(response, data) {
    if (data && data.message) {
        if (typeof data.message === 'object') {
            const errors = [];
            for (const value of Object.values(data.message)) {
                errors.push(...(Array.isArray(value) ? value : [value]));
            }
            return errors.join(', ');
        }
        return data.message;
    }
    if (data && data.error) return data.error;
    return `HTTP ${response.status} ${response.statusText}`;
}
