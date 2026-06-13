# ✂ Shorts Cutter — YouTube → Vertical Clips

Paste a YouTube URL, get AI-selected short-form clips cropped to 9:16, ready to post.

---

## How it works

```
User pastes URL
  → yt-dlp downloads mp4
  → AssemblyAI transcribes audio (word-level timestamps)
  → Claude reads transcript → returns best 3–5 clip moments as JSON
  → ffmpeg cuts + crops each moment to 9:16 (1080×1920)
  → Frontend shows preview + download links
```

---

## Stack

| Layer      | Tech                          |
|------------|-------------------------------|
| Frontend   | Next.js → **Vercel**          |
| Backend    | Node/Express → **Render**     |
| Download   | yt-dlp (system binary)        |
| Transcribe | AssemblyAI REST API           |
| AI         | Claude API (claude-sonnet-4-6) |
| Video cut  | ffmpeg (system binary)        |

---

## Local Development

### Prerequisites

- Node 18+
- Python 3 + `pip install yt-dlp`
- ffmpeg (`brew install ffmpeg` on Mac, `apt install ffmpeg` on Linux)
- An [AssemblyAI](https://assemblyai.com) API key
- An [Anthropic](https://console.anthropic.com) API key

### Backend

```bash
cd backend
cp .env.example .env          # fill in your API keys
npm install
npm run dev                   # runs on :4000
```

### Frontend

```bash
cd frontend
cp .env.local.example .env.local   # set NEXT_PUBLIC_BACKEND_URL=http://localhost:4000
npm install
npm run dev                         # runs on :3000
```

Open [http://localhost:3000](http://localhost:3000).

---

## Deployment

### Backend → Render

1. Push this repo to GitHub.
2. Create a new **Web Service** on [Render](https://render.com), connect your repo.
3. Render will auto-detect `render.yaml` and configure the build.
4. Set these environment variables in the Render dashboard:
   - `ANTHROPIC_API_KEY`
   - `ASSEMBLYAI_API_KEY`
   - `FRONTEND_URL` (your Vercel URL, once deployed)
5. Deploy.

> **Note:** The `render.yaml` installs `ffmpeg` and `yt-dlp` via `apt-get`/`pip` at build time. This takes ~60s on first deploy.

### Frontend → Vercel

1. Import the `frontend/` directory (or the whole repo with root set to `frontend/`) in [Vercel](https://vercel.com).
2. Add environment variable:
   - `NEXT_PUBLIC_BACKEND_URL` = your Render backend URL (e.g. `https://shorts-cutter-backend.onrender.com`)
3. Deploy.

---

## File Structure

```
/youtube-shorts-tool
  /frontend                        ← Next.js app → Vercel
    pages/
      index.js                     ← main UI (URL input, progress, clip cards)
      _app.js
    styles/
      Home.module.css              ← scoped styles
      globals.css
    package.json
    .env.local.example

  /backend                         ← Express API → Render
    server.js                      ← Express setup, static file serving
    routes/
      process.js                   ← POST /api/process, GET /api/status/:id
    utils/
      downloader.js                ← yt-dlp wrapper
      transcribe.js                ← AssemblyAI upload + poll
      clipper.js                   ← Claude API + ffmpeg
    outputs/                       ← processed clips (persisted on Render disk)
    package.json
    .env.example

  render.yaml                      ← Render deployment config
  README.md
```

---

## Environment Variables

### Backend (`backend/.env`)

| Variable             | Description                        |
|----------------------|------------------------------------|
| `ANTHROPIC_API_KEY`  | From console.anthropic.com         |
| `ASSEMBLYAI_API_KEY` | From assemblyai.com/dashboard      |
| `FRONTEND_URL`       | Your Vercel URL (for CORS)         |
| `PORT`               | Defaults to 4000                   |

### Frontend (`frontend/.env.local`)

| Variable                    | Description                  |
|-----------------------------|------------------------------|
| `NEXT_PUBLIC_BACKEND_URL`   | Your Render backend URL      |

---

## Notes

- **Job storage** is in-memory (the `jobs` object in `routes/process.js`). For production with multiple instances, replace with Redis.
- **Output files** are served as static files from `/outputs`. On Render, mount a persistent disk to keep them across deploys (configured in `render.yaml`).
- **yt-dlp** respects YouTube's ToS — only download content you have rights to.
- Clips are cropped from the **horizontal center** of the frame. If your videos are already vertical, remove the crop filter in `clipper.js`.
