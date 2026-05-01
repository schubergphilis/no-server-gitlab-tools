# GitLab Pipeline Trigger

A static web application for triggering GitLab CI pipelines across multiple projects with custom variables. Built for PNL GitLab instance.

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
   cp config.js.example config.js
   ```

   Edit `config.js` and update:
   - `gitlabUrl` - Verify it matches your PNL GitLab instance
   - `projects` - Add your project IDs and variables

3. **Find Project IDs**
   - Navigate to your project in GitLab
   - Go to Settings > General
   - The Project ID is displayed at the top

## Running Locally

Start a local web server:

```bash
# Python 3
python3 -m http.server 8000

# Node.js
npx serve .

# PHP
php -S localhost:8000
```

Open your browser to `http://localhost:8000`

## Deployment

This is a static application - deploy the files to any web server:

- GitHub Pages
- GitLab Pages
- Nginx/Apache
- Any CDN or static hosting service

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
