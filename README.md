# External Field Probe Dashboard

A precision agriculture dashboard for Raspberry Pi robot soil probes. The robot posts soil readings to `/api/recieve`; the Flask backend stores geospatial readings in Neon PostgreSQL with PostGIS, computes grid cells and drip irrigation lines with Shapely, and the React frontend renders the field on Leaflet.

## Project Structure

```text
backend/
  app.py
  models.py
  config.py
  requirements.txt
  utils/
    db.py
    spatial.py
frontend/
  index.html
  vite.config.js
  tailwind.config.js
  postcss.config.js
  package.json
  src/
    main.jsx
    App.jsx
    components/
    hooks/
    styles/
    utils/
```

## Backend Setup

Create a Neon PostgreSQL project and enable PostGIS. The app can initialize the schema for you.

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
set DATABASE_URL=postgresql://USER:PASSWORD@HOST.neon.tech/DB?sslmode=require
python app.py
```

In another terminal, initialize tables:

```bash
curl -X POST http://localhost:5000/api/init-db
```

### Robot Payload

POST readings to the existing spelling:

```bash
curl -X POST http://localhost:5000/api/recieve ^
  -H "Content-Type: application/json" ^
  -d "{\"x\":1,\"y\":2,\"heading\":90,\"moisture\":62.5,\"N\":12,\"P\":7,\"K\":20,\"pH\":6.8,\"uv\":3.1,\"latitude\":17.385,\"longitude\":78.4867,\"crop_pred_wheat\":0.2,\"crop_pred_corn\":0.65,\"crop_pred_soybean\":0.15}"
```

`/api/receive` is also available as an alias, but `/api/recieve` remains the primary endpoint.

## Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

The frontend reads `VITE_API_URL`; if it is unset, it uses `http://localhost:5000`.

```bash
set VITE_API_URL=http://localhost:5000
npm run dev
```

## API

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/send` | Stores Raspberry Pi robot sensor JSON and creates a PostGIS point from `longitude`, `latitude`. |
| `POST` | `/api/recieve` | Backward-compatible alias for robot sensor JSON. |
| `DELETE` | `/api/readings` | Deletes all sensor readings while keeping layouts and drip lines. |
| `GET` | `/recommend?N=...&P=...&K=...&pH=...&moisture=...&uv=...` | Returns crop and fertiliser recommendations from local model files. |
| `POST` | `/api/layouts` | Creates a field polygon, computes drip lines, and stores the layout. |
| `GET` | `/api/layouts` | Lists saved layouts with GeoJSON polygons. |
| `DELETE` | `/api/layouts/<id>` | Deletes a layout and its stored drip lines. |
| `GET` | `/api/layouts/<id>/grid` | Returns grid cells with latest moisture readings per cell. |
| `POST` | `/api/layouts/<id>/test_readings` | Seeds demo sensor readings at grid-cell centroids for testing colors/popups. |
| `GET` | `/api/layouts/<id>/drip_lines` | Returns stored drip lines as a GeoJSON FeatureCollection. |
| `GET` | `/api/layouts/<id>/latest_readings` | Returns the latest 20 readings inside the selected field polygon. |

## Deployment

### Neon

1. Create a Neon PostgreSQL project.
2. Use a database that supports extensions.
3. Run `CREATE EXTENSION IF NOT EXISTS postgis;` or call `/api/init-db` after deploying.
4. Copy the pooled or direct connection string into `DATABASE_URL`.

### Render Backend

Create a Render Web Service pointed at `backend/`.

Build command:

```bash
pip install -r requirements.txt
```

Start command:

```bash
gunicorn app:app --bind 0.0.0.0:$PORT
```

Set environment variables:

```text
DATABASE_URL=postgresql://...
CORS_ORIGINS=https://field-probe.vercel.app
```

### Vercel or Netlify Frontend

Build from `frontend/`.

```bash
npm install
npm run build
```

Publish `frontend/dist` and set:

```text
VITE_API_URL=https://field-probe.onrender.com
```

For Vercel, set `VITE_API_URL` manually in Project Settings > Environment Variables, then redeploy.

## Notes

The backend projects small field polygons to a local equirectangular metric plane for grid and drip-line generation, then converts geometries back to WGS84 GeoJSON for storage and display. This is accurate enough for farm-scale field layouts without a separate GIS server.

## Recommendation Models

Place these files in `backend/`. The app supports both the requested generic names and the supplied filenames:

```text
backend/Crop_recommendation.pkl
backend/fertilizer_reccomendation.pkl
backend/label_encoder_crop.pkl
backend/label_encoder_fertilizer.pkl
```

The Flask app loads them at startup with `joblib`. If they are missing, `/recommend` returns:

```json
{"error": "Models not available"}
```

Test the endpoint:

```bash
curl "http://localhost:5000/recommend?N=52&P=22&K=108&pH=6.4&moisture=32&uv=5.8"
```
