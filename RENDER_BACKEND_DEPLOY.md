# Render Backend Deployment

This repo is prepared to deploy only the Flask backend on Render.

## Files Render Uses

- `render.yaml` at the repo root defines one Python web service.
- `backend/requirements.txt` installs backend dependencies.
- `backend/app.py` exposes the Flask app as `app`.
- `backend/*.pkl` model files are included because the service root is `backend`.

## Render Settings

Use the Blueprint flow if possible:

1. Push this repo to GitHub.
2. Render dashboard: New > Blueprint.
3. Select this repo.
4. Render detects `render.yaml`.
5. Add the required `DATABASE_URL` secret when prompted.

If creating a Web Service manually, use:

```text
Runtime: Python
Root Directory: backend
Build Command: pip install -r requirements.txt
Start Command: gunicorn app:app --bind 0.0.0.0:$PORT
Health Check Path: /api/health
```

Environment variables:

```text
PYTHON_VERSION=3.11.11
DATABASE_URL=<your Neon PostgreSQL URL>
CORS_ORIGINS=https://field-probe.vercel.app
```

## After Deploy

Open the health endpoint:

```text
https://field-probe.onrender.com/api/health
```

Expected response:

```json
{"status":"ok"}
```

Initialize the database once:

```bash
curl -X POST https://field-probe.onrender.com/api/init-db
```

The backend is configured to allow requests from the Vercel frontend:

```text
CORS_ORIGINS=https://field-probe.vercel.app
```

Set this manually in Vercel for the frontend project:

```text
VITE_API_URL=https://field-probe.onrender.com
```

Do this in Vercel Dashboard > Project > Settings > Environment Variables, then redeploy the frontend.
