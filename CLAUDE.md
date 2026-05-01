# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

A static JavaScript web application for triggering GitLab CI pipelines across multiple projects with custom variables. Built for a PNL GitLab instance. Entirely client-side with no backend.

## Development Commands

```bash
# Serve locally
python3 -m http.server 8000
# or
npx serve .
```

Open `http://localhost:8000` in the browser.

## File Structure

- `index.html` — Single-page UI, loads `config.js` then `app.js` at the bottom of `<body>`
- `app.js` — All application logic: auth, API calls, state management, UI rendering
- `config.js` — Instance-specific config (gitignored); copy from `config.js.example`
- `config.js.example` — Template for new deployments
- `styles.css` — Custom styles supplementing Bulma CSS (loaded from CDN)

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

### Token Storage

Tokens are either stored in `sessionStorage` (plain) or `localStorage` (XOR-obfuscated with a browser fingerprint hash via the `Crypto` module). This is obfuscation, not cryptographic encryption.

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