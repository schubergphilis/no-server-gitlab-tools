# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

A client-side JavaScript web application, built for a PNL GitLab instance. Its main feature triggers GitLab CI pipelines across multiple projects with custom variables; it also bundles browser-side utilities (JSON formatter, Base64 encode/decode, X.509 certificate inspector). There is no backend — all logic runs in the browser.

The app is bundled with **Vite**. Third-party libraries (jQuery, Fomantic UI, CodeMirror 5, js-base64, node-forge) are installed from npm and bundled locally — nothing is fetched from a CDN at runtime. The only file loaded outside the bundle is `config.js` (see below).

## Development Commands

Requires Node 24 (`.nvmrc`); the GitHub workflows read the same file.

```bash
npm install      # first time only
npm run dev      # Vite dev server with HMR (default http://localhost:5173)
npm run build    # produce a self-contained dist/
npm run preview  # serve the built dist/ locally
```

`docker-compose.yml` serves the built `dist/` via nginx on port 8080; run `npm run build` first. See `README.md` for the full build/deploy flow.

## File Structure

- `index.html` — Single-page UI. Loads `/config.js` (classic script) then `/src/main.js` (ES module); Vite injects the bundled assets.
- `public/config.js` — Instance-specific config (gitignored, not bundled, editable in `dist/` without rebuilding). `config.js.example` is the template.
- `src/main.js` — Bootstrap: calls each module's `init*()` and passes the login/logout callbacks to `auth.js`.
- `src/state.js` — The single shared `state` object. `src/dom.js` — DOM helpers, `escapeHtml`. `src/ui.js` — tab switching.
- **Auth and storage:** `auth.js` (login page, PAT flow, calls `onLogin`/`onLogout`), `oauth.js` (OAuth PKCE and token refresh), `user-badge.js`, `crypto.js` (token obfuscation), `storage.js` (the single `localStorage` key, legacy migration, import/export), `migrate.js` (the Migrate/Export storage UI).
- **API:** `api.js` — `gitlabRequest` (the only place that builds a request), `gitlabAPI`, `gitlabAPIAll`, `parseApiError`.
- **Projects:** `projects.js` (wires selection), `project-search.js`, `recent-projects.js`, `project-info.js` (Project Info tab), `cicd-variables.js` (fetch/render project + group CI/CD variables, shared with the modal).
- **Pipeline tab:** `pipeline.js` (wires the parts, `openProject`), `branches.js`, `variables.js` (editor + option buttons), `option-values.js` (`function:` resolver), `variable-maps.js`, `catalog.js`, `project-vars.js` (saved variables per project), `launch.js` (trigger + CI/CD variable injection), `calculated-variables.js` ("Calculated variables" modal on a launch result), `pipeline-status.js` (status polling).
- **Tools:** `tools-json.js`, `tools-base64.js`, `tools-cert.js`, with `editors.js` (CodeMirror setup).
- `src/vendor.js`, `src/jquery-setup.js` — expose npm libraries as the globals the code expects. `src/styles.scss` — dark theme styles.
- `dist/` — Build output (gitignored); what gets deployed.

Dependencies flow one way: `main` → feature modules → `api`/`storage`/`dom`/`state`. Keep it free of import cycles (feature modules talk to each other through callbacks, e.g. `initAuth({ onLogin, onLogout })`).

## Architecture

### Global State

`app.js` maintains a single `state` object:
```js
const state = {
    accessToken, currentUser, selectedProject, selectedBranch,
    projects, branches, variables, variableMaps, currentVariableMap
}
```

All UI sections are hidden/shown imperatively via `style.display` — there is no reactive framework.

### Authentication

Two ways in, both ending in `state.accessToken` (a Bearer token for `gitlabAPI()` / `apiRequest()`):
- **OAuth (PKCE)** — enabled when `CONFIG.oauthClientId` is set. `src/oauth.js` implements the authorization-code flow with PKCE against `${gitlabUrl}/oauth/authorize` and `/oauth/token`. `getValidToken()` is awaited before every API request and refreshes the short-lived access token (refresh tokens rotate; concurrent refreshes share one request). The redirect URI is `location.origin + location.pathname` and must be registered on the GitLab application exactly.
- **Personal access token** — pasted by the user (see Token Storage).

### Token Storage

All persistent data lives in one `localStorage` key (`no-server-gitlab-tools`) managed by `src/storage.js` (`store.get/set/update/remove`); old multi-key layouts are migrated on first load. OAuth: the access token is only in memory and this tab's `sessionStorage`; with "Remember", only the obfuscated refresh token is stored (`oauth` field).

Personal access tokens are either stored in `sessionStorage` (plain) or `localStorage` (XOR-obfuscated with a browser fingerprint hash via the `Crypto` module). This is obfuscation, not cryptographic encryption.

### Project Discovery

Projects are NOT loaded from config at startup. The search box (`#projectSearch`) supports three modes, all hitting the GitLab API:
1. **GitLab URL** — regex-extracts the project path, calls `/projects/:encoded_path`
2. **Numeric ID** — calls `/projects/:id` directly
3. **Search term** — calls `/projects?search=...&membership=true` with 500ms debounce

### Variable Maps (the core config concept)

`CONFIG.variable_maps` is an array of named variable sets, each with a `scope` controlling which projects they appear for:

| scope | scope_detail | behavior |
|-------|-------------|----------|
| `global` | (none) | shown for every project |
| `project` | GitLab project ID (string) | shown only for that project |
| `group` | partial group name (string) | shown when `path_with_namespace` contains it |

Variable values can be a **string** (text input) or an **array** (rendered as a `<select>` dropdown). On pipeline trigger, array variables use the currently selected option.

After a successful pipeline trigger, the current variable state is saved to `localStorage` keyed as `project_vars_<projectId>` and auto-loaded on next project selection.

## Configuration Format

`gitlabUrl` is optional. When absent, `src/auth.js` shows a "GitLab URL" field on the token page, stores it in `localStorage` (`gitlab_url`) and writes it into `CONFIG.gitlabUrl` at runtime, so the rest of the app is unchanged.

```js
const CONFIG = {
    gitlabUrl: 'https://gitlab.pnl.gov',
    variable_maps: [
        {
            label: 'My Pipeline',          // shown in the dropdown
            scope: 'global',               // 'global' | 'project' | 'group'
            // scope_detail: '12345',      // required for 'project' and 'group' scopes
            variables: {
                ENVIRONMENT: ['dev', 'tst', 'prd'],  // array = dropdown
                DEBUG: 'false'                        // string = text input
            }
        }
    ]
};
```

The `config.js.example` file still documents the legacy `projects` format — **use `variable_maps` instead**; `CONFIG.projects` is no longer read by `app.js`.

## GitLab API

Base: `${CONFIG.gitlabUrl}/api/v4`  
Auth header: `Authorization: Bearer <token>`  
All calls go through `gitlabAPI(endpoint)` which throws on non-2xx responses.

Key endpoints used:
- `GET /user` — validate token and get username
- `GET /projects?search=...&membership=true&per_page=20` — search
- `GET /projects/:id` — lookup by ID or URL path
- `GET /projects/:id/repository/branches` — branch list
- `POST /projects/:id/pipeline` — trigger with `{ ref, variables: [{key, value, variable_type}] }`