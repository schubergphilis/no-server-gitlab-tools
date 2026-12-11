# Tools

No-server tooling. Includes a GitLab CI pipeline trigger plus assorted browser-side utilities (JSON formatter, Base64 encoder/decoder).

## Features

- Personal Access Token authentication
- Select from configured projects
- Choose branch to trigger pipeline on
- Edit pipeline variables before triggering
- Fully client-side (no backend required)
- Token storage in browser (optional persistence)

## Setup

1. **Create Personal Access Token in GitLab**
   - Navigate to `https://gitlab.pnl.gov/-/profile/personal_access_tokens`
   - Click "Add new token"
   - Name: "Pipeline Trigger"
   - Scopes: Check `api`
   - Click "Create personal access token"
   - **Copy the token immediately** (you won't see it again)

2. **Configure the Application**
   ```bash
   cp config.js.example public/config.js
   ```

   Edit `public/config.js` and update:
   - `gitlabUrl` - Verify it matches your PNL GitLab instance
   - `variable_maps` - Add your named variable sets (see `CLAUDE.md` for the format)

   `config.js` is loaded at runtime as a plain global and is **not** bundled, so
   you can change it without rebuilding. It is gitignored.

3. **Find Project IDs**
   - Navigate to your project in GitLab
   - Go to Settings > General
   - The Project ID is displayed at the top

## Running Locally

Install dependencies once, then start the Vite dev server:

```bash
npm install
npm run dev
```

Open your browser to the URL Vite prints (default `http://localhost:5173`). The
dev server hot-reloads on changes and serves `public/config.js` at `/config.js`.

## Building a Production Bundle (`dist/`)

The app uses [Vite](https://vitejs.dev/). All third-party libraries (jQuery,
Fomantic UI, CodeMirror, js-base64, node-forge) are installed from npm and
bundled locally — nothing is fetched from a CDN at runtime.

```bash
npm install      # first time only
npm run build    # outputs a self-contained dist/
```

This produces a `dist/` directory containing:

- `index.html` with hashed, minified JS/CSS asset references
- `assets/` — the bundled app code, vendored libraries, CSS, and icon fonts
- `config.js` — copied verbatim from `public/config.js` (not bundled)

To preview the production build locally before deploying:

```bash
npm run preview
```

### Configuring the deployed bundle

Because `config.js` is copied as-is and loaded at runtime, you can point an
existing `dist/` at a different GitLab instance (or change variable maps)
**without rebuilding** — just edit/replace `dist/config.js`. If you build on a
machine that has no `public/config.js`, drop your `config.js` into `dist/`
after the build instead.

## Deployment

Build with `npm run build`, then deploy the contents of **`dist/`** to any
static web server:

- GitHub Pages / GitLab Pages
- Nginx/Apache
- Any CDN or static hosting service
- Docker — `docker compose up` serves `dist/` via nginx on port 8080 (see
  `docker-compose.yml`); run `npm run build` first

**Important:** The application works anywhere - no callback URL configuration needed!

## Security Notes

- Access tokens can be stored in `localStorage` (persistent) or `sessionStorage` (session-only) based on your choice
- Never commit `config.js` to version control (it's gitignored)
- Use HTTPS in production
- Only use on trusted devices
- Personal Access Tokens have the same permissions as your GitLab account
- You can revoke tokens anytime at `https://gitlab.pnl.gov/-/profile/personal_access_tokens`

## Usage

1. Open the application in your browser
2. Enter your GitLab Personal Access Token
3. Optionally check "Remember token" to persist it
4. Search and select a project
5. Choose a branch
6. Edit pipeline variables if needed
7. Click "Trigger Pipeline"

## Troubleshooting

**"Authentication failed" error:**
- Verify your Personal Access Token is valid
- Check that the token has `api` scope
- Ensure the token hasn't expired
- Verify `config.js` has the correct `gitlabUrl`

**"No projects found":**
- Check that `config.js` has projects configured
- Verify project IDs are correct

**CORS errors:**
- GitLab supports CORS for authenticated API requests
- Ensure you're using a valid access token

## License

MIT
