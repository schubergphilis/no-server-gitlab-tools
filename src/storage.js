// All persistent state lives in ONE localStorage entry (a JSON object), so this
// app leaves a single, clearly named key on a shared origin such as
// schubergphilis.github.io instead of many generic ones.
//
//   { v: 1, gitlabUrl, token, tokenKey, recentProjects, recentProjectsClosed,
//     projectVars: { <projectId>: { VAR: 'value' } } }
//
// The session-only token (when "Remember token" is off) is kept separately in
// sessionStorage under the same key name, so it never reaches disk.
//
// Older versions used several unprefixed keys (gitlab_token, recentProjects,
// project_vars_<id>, ...). They are migrated into the blob on first load.

const KEY = 'no-server-gitlab-tools';
const VERSION = 1;

// Never exported or imported: the obfuscation is reversible, so a file with
// these would leak the PAT.
const SECRET_FIELDS = ['token', 'tokenKey', 'oauth'];
const IMPORTABLE_FIELDS = ['gitlabUrl', 'recentProjects', 'recentProjectsClosed', 'projectVars'];

const LEGACY_KEY = /^(gitlab_url|gitlab_token|gitlab_token_key|recentProjects|recentProjectsClosed|project_vars_.+)$/;

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function parseMaybe(value) {
    if (typeof value !== 'string') return value;
    try {
        return JSON.parse(value);
    } catch {
        return undefined;
    }
}

// Convert [key, value] pairs in the old multi-key layout to the blob layout.
// Unknown keys are ignored, so a full dump of a shared origin is safe to feed in.
function legacyToBlob(entries) {
    const data = {};
    for (const [key, raw] of entries) {
        if (!LEGACY_KEY.test(key)) continue;
        if (key === 'gitlab_url') {
            if (typeof raw === 'string') data.gitlabUrl = raw;
        } else if (key === 'gitlab_token') {
            if (typeof raw === 'string') data.token = raw;
        } else if (key === 'gitlab_token_key') {
            if (typeof raw === 'string') data.tokenKey = raw;
        } else if (key === 'recentProjects') {
            const list = parseMaybe(raw);
            if (Array.isArray(list)) data.recentProjects = list;
        } else if (key === 'recentProjectsClosed') {
            data.recentProjectsClosed = raw === true || raw === 'true';
        } else {
            const vars = parseMaybe(raw);
            if (isPlainObject(vars)) {
                data.projectVars = data.projectVars || {};
                data.projectVars[key.slice('project_vars_'.length)] = vars;
            }
        }
    }
    return data;
}

function write(data) {
    localStorage.setItem(KEY, JSON.stringify(data));
}

function read() {
    try {
        const data = JSON.parse(localStorage.getItem(KEY));
        return isPlainObject(data) ? data : null;
    } catch {
        return null;
    }
}

// One-time move from the old multi-key layout. Only the exact legacy key names
// are touched; anything else on the origin is left alone.
function migrateLegacy() {
    const legacyKeys = Object.keys(localStorage).filter(k => LEGACY_KEY.test(k));
    const data = { v: VERSION, ...legacyToBlob(legacyKeys.map(k => [k, localStorage.getItem(k)])) };
    write(data);
    legacyKeys.forEach(k => localStorage.removeItem(k));
    return data;
}

function load() {
    return read() || migrateLegacy();
}

export const store = {
    get(name, fallback = null) {
        const value = load()[name];
        return value === undefined ? fallback : value;
    },

    set(name, value) {
        const data = load();
        data[name] = value;
        write(data);
    },

    remove(name) {
        const data = load();
        delete data[name];
        write(data);
    },

    // Read-modify-write in one synchronous step.
    update(name, fn, fallback = null) {
        const data = load();
        data[name] = fn(data[name] === undefined ? fallback : data[name]);
        write(data);
    },
};

export const sessionToken = {
    get() {
        // Fall back to the pre-blob key so an open tab survives the upgrade.
        return sessionStorage.getItem(KEY) || sessionStorage.getItem('gitlab_token');
    },
    set(token) {
        sessionStorage.setItem(KEY, token);
    },
    clear() {
        sessionStorage.removeItem(KEY);
        sessionStorage.removeItem('gitlab_token');
    },
};

// Tab-lifetime OAuth session (access + refresh token), kept out of localStorage.
export const sessionOAuth = {
    get() {
        try {
            const data = JSON.parse(sessionStorage.getItem(`${KEY}:oauth`));
            return isPlainObject(data) ? data : null;
        } catch {
            return null;
        }
    },
    set(session) {
        sessionStorage.setItem(`${KEY}:oauth`, JSON.stringify(session));
    },
    clear() {
        sessionStorage.removeItem(`${KEY}:oauth`);
    },
};

// Everything except the tokens and the obfuscation key.
export function exportData() {
    const data = { ...load() };
    SECRET_FIELDS.forEach(f => delete data[f]);
    return data;
}

// Merge an export into the stored blob. Accepts both the current format and
// exports from older versions (flat key/value pairs). Returns the number of
// items imported.
export function importData(input) {
    const incoming = 'v' in input ? input : legacyToBlob(Object.entries(input));
    const data = load();
    let count = 0;

    for (const field of IMPORTABLE_FIELDS) {
        const value = incoming[field];
        if (value === undefined) continue;
        if (field === 'projectVars') {
            if (!isPlainObject(value)) continue;
            data.projectVars = { ...data.projectVars, ...value };
            count += Object.keys(value).length;
        } else {
            data[field] = value;
            count += 1;
        }
    }

    if (count > 0) write(data);
    return count;
}
