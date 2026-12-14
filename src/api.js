import { getValidToken } from './oauth.js';

// GitLab API base: `${CONFIG.gitlabUrl}/api/v4`, Bearer-token auth.
// CONFIG is a runtime global provided by public/config.js (not bundled).

// All calls go through gitlabAPI(); throws on non-2xx responses.
export async function gitlabAPI(endpoint) {
    const response = await fetch(`${CONFIG.gitlabUrl}/api/v4${endpoint}`, {
        headers: { 'Authorization': `Bearer ${await getValidToken()}` }
    });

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
