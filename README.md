# No-server GitLab Tools 

**Trigger GitLab CI pipelines with custom variables, straight from your browser. No server, no database, no chance to leak data.**

**Current URL:** https://schubergphilis.github.io/no-server-gitlab-tools/

This single page webapp saves your key and last-known configuration for each pipeline with (reversible) encryption in your browsers local storage.

The main purpose is to repeatedly trigger pipelines (for example, for in pipeline development) without having to go through the GitLab UI every time. It also allows you to save and reuse sets of variables for each pipeline. As a bycatch I added a few other tools (JSON formatter, Base64 encoder/decoder, certificate inspector) that work entirely in the browser and do not pass any data to any server.

---

### Tabs

- **Pipeline**: paste a GitLab URL, a numeric project ID, or just type a name and the app will find the project for you. Then select a branch, pick a variable map (or create one), and trigger the pipeline.
- **Project info** : shows the project description, last commit, and a clickable list of branches and tags. 
- **JSON**: a JSON formatter and validator.
- **Base64**: a Base64 encoder/decoder.
- **Certificate**: paste a PEM certificate and see its details.

---

## Running pipelines
From the pipeline tab, enter a GitLab URL or project ID, select a branch, pick a variable map (or create one), and click **Trigger pipeline**. The app will call the GitLab API to trigger the pipeline with the selected variables.

- The default branch will be selected automatically, but you can change it to any branch or tag in the project if you need to run the pipeline against that.
- "Preset configurations" are taken from the `config.js` file and are matched against the project ID or group path. If a matching preset is found, it will be selected automatically. You can also create your own variable maps and save them in your browser's local storage.
- Note the CI/CD var option. When running pipelines with includes, pipeline variables are not passed to the included templates. If you want to pass variables to the included templates, check this option. This will add the variable as a project CI/CD variable in the pipeline and reset or remove it after the pipeline is triggered.

When starting the pipeline, a result block will be appended to the page showing the realtime status and allowing you to either click into Gitlab, or cancel the pipeline if it is still running. 

## Authentication

### Sign in with GitLab (OAuth)

When `oauthClientId` is set in `config.js`, the login page shows **Sign in with GitLab**. You authorize the page on GitLab and it then acts as you, with exactly the access you already have. The access token is short-lived (about 2 hours) and renewed automatically; you can revoke the page under *GitLab → Preferences → Applications → Authorized applications*. **Clear Token** signs out and revokes it as well.

To set it up, create an application in GitLab (*Preferences → Applications*, or at group or instance level):

- **Redirect URI:** the URL of this page including the trailing slash, one per line (for example `https://schubergphilis.github.io/no-server-gitlab-tools/` and `http://localhost:5173/` for development). It must match exactly.
- **Confidential:** unchecked (a browser app cannot keep a secret; PKCE replaces it).
- **Scopes:** `api`.

Then put the **Application ID** in `config.js` as `oauthClientId`.

### Personal access token

Without `oauthClientId`, or via *Use a personal access token instead*, enter your **GitLab URL** if it's not in config.js and add a **Personal Access Token** with the `api` scope. This will be saved with reversible obfuscation in your browser's local storage.

Create a token under *GitLab → Preferences → Access tokens*. The link on the login page takes you there once you've entered your URL.

Optionally, there is a "Migrate storage" button on the login page to import/export your saved variables and recent projects from one browser to another, in case I switch pages again. 

#### Security notes

- With OAuth and *Remember token*, only the refresh token is kept in `localStorage` (obfuscated); the access token stays in memory and in this tab's `sessionStorage`. Without *Remember token*, nothing is kept after the tab closes.
- With *Remember token* dashed the token is kept in `localStorage` for this hostname. Any script on https://schubergphilis.github.io in theory is able to access it. It is **not truly encrypted, just obfuscated**. 
- A Gitlab "personal access token" has the same power as your account for the scopes you grant. Use the smallest scope that works (`api` is required to trigger pipelines), set an expiry, and only use this on devices you trust.
- Revoke tokens any time from your GitLab access-token settings.

## Configuration (optional)

This page can be configured with a `config.js` file in the `public/` folder. If you don't provide a `config.js`, the app will ask for your GitLab URL on the login page and store it in localStorage.

To ship presets (variable maps, a variable catalog, extra buttons), create `public/config.js`:

```bash
cp config.js.example public/config.js
```

```js
const CONFIG = {
    // Optional. Leave out to get a "GitLab URL" field on the login page.
    gitlabUrl: 'https://gitlab.example.com',

    // Optional. Application ID of a GitLab OAuth application; enables "Sign in with GitLab".
    // oauthClientId: 'your-application-id',

    
    // Variable maps will offer a default set of pipeline variables and be shown in a dropdown on the pipeline page. Each map has a scope that controls which projects it appears for.
    variable_maps: [
        {
            label: 'My Pipeline',        // shown in the dropdown
            scope: 'global',             // 'global' | 'project' | 'group'
            // scope_detail: '12345',    // project ID, or part of the group path
            // scope_detail: 'my-group', // project ID, or part of the group path
            variables: {
                ENVIRONMENT: ['dev', 'tst', 'prd'],  // array  -> dropdown
                DEBUG: 'false'                       // string -> text input
            }
        }
    ],

    // The variable catalog is a set of extra key / values with added description. 
    variable_catalog: {
        RUN_TESTS: { description: 'Run the test suite', values: ['true', 'false'], default: 'true' }
    }
    
    // Options allow adding custom buttons to the variable map editor and should be used to extend the functionality of the app. The value can be a string, an array (for a dropdown) or a function call.
    // This is an example of a button that adds a variable with a value that is the result of a function call, in this case a function that returns the branch names of a given project.
    options: {
        "CPT CI_TEMPLATES_BRANCH": {
            button_name: "Add CI_TEMPLATES_BRANCH",
            key: "CI_TEMPLATES_BRANCH",
            value: "function:getBranchNames('cpt/gitlab-ci-templates')",
        }
    },
};
```

`config.js` is loaded **at runtime** and is not bundled, so you can edit `dist/config.js` without rebuilding. It is gitignored. See `config.js.example` for the full format.

---

## GitHub Pages (automatic)

Every push to `master` builds the app and publishes it via [`.github/workflows/pages.yml`](.github/workflows/pages.yml).

One-time setup in the repo:

1. **Settings → Pages → Source:** *GitHub Actions*.
2. **Settings → Environments → github-pages:** make sure `master` is an allowed deployment branch.
3. *(Optional)* **Settings → Secrets and variables → Actions → New repository secret** named `CONFIG_JS`, containing the full text of your `config.js`.

> **The deployed `config.js` is public.** Even when it comes from a secret, it is written into the published site and anyone can read `/config.js`. Only put things in there you are happy to share. With no secret the site ships an empty config and asks for the GitLab URL on the login page.



## Migrating your browser storage

Settings such as saved variables and recent projects live in your browser's `localStorage`, which is **per origin**. Moving from `localhost:8080` to the hosted site means starting empty, unless you migrate. Everything is kept in a single `localStorage` key, `no-server-gitlab-tools`, and the token and its obfuscation key are never exported.

1. On the old page, click **Export storage** and open the downloaded JSON file.
2. On the new page's login screen, click **Migrate storage**, paste the JSON, and hit **Import**.

Exports from older versions of this page (flat key/value pairs) can be imported as well. The first time a newer version loads, it moves any old-style keys into the single key automatically.

---

## Development

| Command | Does |
|---|---|
| `npm run dev` | Vite dev server with HMR |
| `npm run build` | Production bundle in `dist/` |
| `npm run preview` | Serve the built `dist/` locally |

Plain JavaScript modules in `src/`, jQuery and Fomantic UI for the UI, CodeMirror 5 for editors. No framework. `CLAUDE.md` has a deeper tour of the architecture.

