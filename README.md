# NAVIS AI — Intelligent Navigation Cane Software Prototype

A modular, GitHub-ready prototype for a voice-first assistive navigation platform. The current release includes a FastAPI backend, SQLite storage, account registration/login, location capture and simulation, rule-based assistant intents, dashboard SOS events, and safe-zone CRUD. The React dashboard includes a text/voice assistant UI, location view, device simulation status, and emergency controls.

> **Safety:** NAVIS is an academic prototype. It does not detect obstacles, stairs, traffic or hazards, and it is not an emergency service. GPS may be inaccurate. Continue using conventional mobility aids and judgement. SOS creates a dashboard record only; no SMS, phone call, email or external emergency dispatch is sent.

## Stack
- Frontend: React + TypeScript + Vite, Lucide icons
- Backend: Python + FastAPI + Pydantic + SQLAlchemy
- Database: SQLite (change `DATABASE_URL` to PostgreSQL later)
- Authentication: signed HMAC token + PBKDF2 password hashes
- Voice: browser Speech Recognition (where supported) and browser Speech Synthesis
- Intent detection: transparent rule-based matching with fallback; **not a trained ML model or LLM**
- Location: browser geolocation or explicit simulation

## Windows quick start
Prerequisites: Python 3.10+ and Node.js 20+.\nOpen two PowerShell terminals.

### Terminal A — backend
```powershell
cd navis-ai\backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
Copy-Item .env.example .env
uvicorn app.main:app --reload --port 8000
```
Expected: `Uvicorn running on http://127.0.0.1:8000`. API docs: http://127.0.0.1:8000/docs.

### Terminal B — frontend
```powershell
cd navis-ai\frontend
npm install
npm run dev
```
Open http://localhost:5173.

### First use
1. Register a new account.
2. Dashboard starts in explicitly labelled simulation mode.
3. Click **Start GPS simulation** to add a demo coordinate near Kolkata.
4. Try Voice Assistant text: “hello”, “where am I?”, “is my device connected?”, “take me to the pharmacy”.
5. In Emergency, trigger a test SOS. Confirm the warning; this only adds a local dashboard event.
6. Add a safe-zone record. Geofence entry/exit monitoring is not yet active in this release.

## Environment
`backend/.env` is local and must not be committed. Set a strong `SECRET_KEY` for any non-local deployment. `.env.example` is safe to commit.

## API
- `GET /api/health`
- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`
- `GET /api/dashboard`
- `POST /api/location/update`, `GET /api/location/current`, `GET /api/location/history`
- `POST /api/simulation/start`, `POST /api/simulation/move`
- `POST /api/assistant/message`, `POST /api/assistant/intent`
- `POST /api/emergency/sos`, `GET /api/emergency/history`, `PATCH /api/emergency/{id}/resolve`
- `POST /api/geofences`, `GET /api/geofences`, `DELETE /api/geofences/{id}`

## Test
```powershell
cd navis-ai\backend
.\.venv\Scripts\Activate.ps1
pytest -q
```

## Known limits in this first integrated release
- Caregiver relationships, consent-based caregiver tracking, and role permissions beyond user/caregiver registration are not implemented yet.
- Route/geocoding providers and step-by-step route guidance are not wired yet.
- Safe zones are stored but geofence crossing events/notifications are not implemented yet.
- SOS does not send SMS/email/calls; no provider is configured.
- Hardware sensor telemetry, battery, ESP32/GSM integration are not implemented.
- Browser voice recognition support varies; text chat works without it.
- The assistant is rule-based and not an LLM or trained classifier.
- The map screen opens OpenStreetMap at the user's coordinates rather than embedding an interactive map in this starter release.

## Repository layout
```text
navis-ai/
  backend/app/ (API, config, auth, database, models, assistant)
  backend/tests/
  frontend/src/ (React dashboard and API client)
  docs/
```

## Next implementation stages
1. Provider-based Nominatim geocoding + OSRM routing, route display and navigation session state.
2. Interactive Leaflet map, simulated movement replay and stale-location states.
3. Caregiver link requests, user consent, caregiver-specific views and permission checks.
4. Geofence calculations, transition events and dashboard notifications.
5. ML intent classifier with a local training dataset, evaluation and confidence threshold.
6. Hardware API contract and device key authentication (firmware remains out of scope).
7. Automated tests for SOS, geofence, permissions and navigation providers; production hardening.
