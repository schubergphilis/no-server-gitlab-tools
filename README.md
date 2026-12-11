# 🚀 Serverless GitLab Pipeline UI

[![Deploy to GitHub Pages](https://github.com/schubergphilis/serverless-gitlab-pipeline-ui/actions/workflows/pages.yml/badge.svg)](https://github.com/schubergphilis/serverless-gitlab-pipeline-ui/actions/workflows/pages.yml)
![No backend](https://img.shields.io/badge/backend-none-brightgreen)
![Built with Vite](https://img.shields.io/badge/built%20with-Vite-646cff)

**Trigger GitLab CI pipelines with custom variables, straight from your browser. No server, no database, no OAuth app.**

👉 **Live:** https://schubergphilis.github.io/serverless-gitlab-pipeline-ui/

Everything runs client-side. Your Personal Access Token goes from your browser to *your* GitLab instance and nowhere else.

---

## ✨ What you get

| Tab | What it does |
|---|---|
| 🔑 **Authentication** | Point it at any GitLab instance, paste a Personal Access Token, optionally remember it. |
| ▶️ **Pipeline** | Find a project, pick a branch or tag, tweak variables, hit **Trigger Pipeline**. |
| 📋 **Project Info** | Quick look at a project: CI/CD status, branches, recent commits, shortcuts to settings. |
| 🧩 **JSON** | Format, validate and copy JSON (CodeMirror editor). |
| 🔤 **Base64** | Encode and decode Base64 in the browser. |
| 📜 **Certificate** | Paste PEM X.509 certificates and inspect them. Parsed locally with node-forge. |

### Pipeline tab highlights

- 🔎 **Smart project search**: paste a GitLab URL, a numeric project ID, or just type a name.
- 🕘 **Recent projects** for one-click access.
- 💾 **Remembers your variables** per project after every successful trigger.
- 🗂️ **Variable maps**: named sets of variables, scoped globally, per project, or per group.
- 📚 **Variable catalog** ("Browse variables"): a searchable list of known variables with descriptions and defaults.
- 🔽 **Dropdown values**: variables can be a free-text field or a fixed list of options.
- ➕ **Extra option buttons** that add ready-made variables, including ones populated live from the API (e.g. branch names).

---

## ⚡ Quick start

```bash
npm install
npm run dev        # http://localhost:5173, hot reload
```

Open the page, enter your **GitLab URL** and a **Personal Access Token** with the `api` scope, and you're in.

Create a token under *GitLab → Preferences → Access tokens*. The link on the login page takes you there once you've entered your URL.

---

## ⚙️ Configuration (optional)

The app works with **no configuration at all**: if there is no `gitlabUrl`, the login page asks for it and remembers it in your browser.

To ship presets (variable maps, a variable catalog, extra buttons), create `public/config.js`:

```bash
cp config.js.example public/config.js
```

```js
const CONFIG = {
    // Optional. Leave out to get a "GitLab URL" field on the login page.
    gitlabUrl: 'https://gitlab.example.com',

    variable_maps: [
        {
            label: 'My Pipeline',        // shown in the dropdown
            scope: 'global',             // 'global' | 'project' | 'group'
            // scope_detail: '12345',    // project ID, or part of the group path
            variables: {
                ENVIRONMENT: ['dev', 'tst', 'prd'],  // array  -> dropdown
                DEBUG: 'false'                       // string -> text input
            }
        }
    ],

    variable_catalog: {
        RUN_TESTS: { description: 'Run the test suite', values: ['true', 'false'], default: 'true' }
    }
};
```

`config.js` is loaded **at runtime** and is not bundled, so you can edit `dist/config.js` without rebuilding. It is gitignored. See `config.js.example` for the full format.

---

## 🌍 Deployment

### GitHub Pages (automatic)

Every push to `master` builds the app and publishes it via [`.github/workflows/pages.yml`](.github/workflows/pages.yml).

One-time setup in the repo:

1. **Settings → Pages → Source:** *GitHub Actions*.
2. **Settings → Environments → github-pages:** make sure `master` is an allowed deployment branch.
3. *(Optional)* **Settings → Secrets and variables → Actions → New repository secret** named `CONFIG_JS`, containing the full text of your `config.js`.

> ⚠️ **The deployed `config.js` is public.** Even when it comes from a secret, it is written into the published site and anyone can read `/config.js`. Only put things in there you are happy to share. With no secret the site ships an empty config and asks for the GitLab URL on the login page.

### Docker / nginx

```bash
npm run build
docker compose up        # serves dist/ on http://localhost:8080
```

### Any static host

`npm run build` produces a self-contained `dist/` (relative paths, no CDN calls). Drop it on S3, nginx, Netlify, anywhere.

---

## 🚚 Migrating your browser storage

Settings such as saved variables and recent projects live in your browser's `localStorage`, which is **per origin**. Moving from `localhost:8080` to the hosted site means starting empty, unless you migrate:

1. On the old page, open the dev console (F12) and run:
   ```js
   const skip = ['gitlab_token', 'gitlab_token_key'];   // never export the token
   copy(JSON.stringify(Object.fromEntries(
     Object.entries(localStorage).filter(([k]) => !skip.includes(k))
   ), null, 2));
   ```
2. On the new page's login screen, click **Migrate storage**, paste the JSON, and hit **Import**.

---

## 🔒 Security notes

- **No backend.** The token is only ever sent to the GitLab URL you configure.
- With *Remember token* the token is kept in `localStorage`, **obfuscated, not encrypted**. Without it, it lives in `sessionStorage` for the current tab only.
- A PAT has the same power as your account for the scopes you grant. Use the smallest scope that works (`api` is required to trigger pipelines), set an expiry, and only use this on devices you trust.
- Revoke tokens any time from your GitLab access-token settings.
- Your GitLab instance must allow cross-origin API calls (CORS) from wherever you host this.
- Use HTTPS in production.

---

## 🛠️ Development

| Command | Does |
|---|---|
| `npm run dev` | Vite dev server with HMR |
| `npm run build` | Production bundle in `dist/` |
| `npm run preview` | Serve the built `dist/` locally |

Plain JavaScript modules in `src/`, jQuery and Fomantic UI for the UI, CodeMirror 5 for editors. No framework. `CLAUDE.md` has a deeper tour of the architecture.

## 📄 License

MIT
