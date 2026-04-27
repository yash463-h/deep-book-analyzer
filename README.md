# Deep Book Analyzer

Deep Book Analyzer is a premium full-stack web app for generating structured literary analysis, saving a personal reading vault, and exporting analysis in multiple formats.

## Features

- Premium dark editorial UI
- Deep-dive AI analysis with the three requested sections
- Optional account system with email + password login
- Saved analysis history for each user
- Export current or saved analysis as Markdown, JSON, or plain text
- Deployment-ready Express app with environment-variable based configuration
- OpenAI-compatible backend support for both hosted APIs and local Ollama
- Built-in demo mode for free public deployments without a live AI bill

## Local Setup

1. Open a terminal in this project folder.
2. Install dependencies:

```powershell
npm install
```

If PowerShell blocks `npm` on your machine, use:

```powershell
npm.cmd install
```

3. Create the environment file:

```powershell
Copy-Item .env.example .env
```

4. Edit `.env` and set the following:

```env
PORT=3000
OPENAI_API_KEY=YOUR_REAL_OPENAI_KEY
OPENAI_MODEL=gpt-5.4-mini
SESSION_SECRET=YOUR_OWN_LONG_RANDOM_SECRET
DATA_DIR=./data
AI_BASE_URL=https://api.openai.com
AI_MODE=remote
```

For a free local Ollama setup, use:

```env
PORT=3000
OPENAI_API_KEY=ollama
OPENAI_MODEL=llama3.2
SESSION_SECRET=YOUR_OWN_LONG_RANDOM_SECRET
DATA_DIR=./data
AI_BASE_URL=http://localhost:11434
AI_MODE=remote
```

For a free public demo deployment, use:

```env
PORT=3000
OPENAI_API_KEY=
OPENAI_MODEL=demo-analyst-v1
SESSION_SECRET=YOUR_OWN_LONG_RANDOM_SECRET
DATA_DIR=./data
AI_BASE_URL=https://api.openai.com
AI_MODE=demo
```

5. Start the server:

```powershell
npm start
```

PowerShell fallback:

```powershell
npm.cmd start
```

6. Open `http://localhost:3000`

## Using Ollama For Free Local Responses

This app now supports Ollama through its OpenAI-compatible API.

1. Install Ollama from [ollama.com](https://ollama.com/)
2. Start Ollama
3. Pull a local model:

```powershell
ollama pull llama3.2
```

4. Set your `.env` using the Ollama example above
5. Start the app:

```powershell
npm start
```

PowerShell fallback:

```powershell
npm.cmd start
```

6. Verify Ollama itself is running by opening `http://localhost:11434`

## Free Permanent Demo Deployment

This project now includes a server-side demo mode that generates structured mock analysis without calling any paid AI provider.

### What demo mode does

- Keeps the same UI and product flow
- Produces book-specific mock analysis in the same three-section structure
- Avoids OpenAI billing entirely
- Works well for portfolio demos, family sharing, and product previews

### What demo mode does not do

- It does not provide fact-verified literary analysis
- Outputs are intentionally illustrative, not authoritative

### Render setup

The included [render.yaml](C:/Users/HP/Documents/Codex/2026-04-27/act-as-a-senior-full-stack-2/render.yaml) is now configured for a free Render web service in demo mode.

Deployment flow:

1. Push this project to GitHub
2. Sign in to Render
3. Choose `New +` -> `Blueprint`
4. Connect your repository
5. Render will create a stable public `.onrender.com` link
6. Share that public link with anyone

### Free Render limitations

According to Render's official free-web-service docs, free services can spin down after 15 minutes of inactivity and use an ephemeral filesystem, so server-side saved history may reset after redeploys or restarts. Sources:
- [Render free web services](https://render.com/docs/free)
- [Render Blueprint YAML reference](https://render.com/docs/blueprint-spec)

## Verification Checklist

1. Open `http://localhost:3000/health`
2. Confirm the response includes `"status":"ok"`
3. Open the main page and verify the premium dark layout loads
4. Submit an empty analysis request and confirm the validation error appears
5. Generate an analysis and confirm all three sections populate
6. Register a user account and confirm saved history appears in the vault
7. Export the current result as Markdown, JSON, and TXT

## Deployment On Render

This repo includes a `render.yaml` blueprint for a free demo deployment on Render.

### Recommended Path

1. Push the project to GitHub
2. In Render, choose `New +` -> `Blueprint`
3. Select the repository
4. Approve the default free demo settings
5. After deploy, open the generated `.onrender.com` URL

### Important Notes

- Persistent login/history storage uses JSON files in the `data` directory.
- On Render's free web service plan, filesystem changes are ephemeral, so account/history data should be treated as demo-only.
- Free Render services can spin down after idle periods, so the first request after inactivity may be slower.

## Suggested Next Upgrades

- Replace file-based storage with PostgreSQL for multi-instance scalability
- Add full-text search over saved analyses
- Add PDF export
- Add team workspaces and shared reading rooms
