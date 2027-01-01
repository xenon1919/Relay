# RELAY — AI-Powered Disaster Intelligence & Response Coordination

**Category:** Communities and Daily Life  
**Scenario (MVP):** Urban flooding (using clearly labeled **SIMULATED** demo data)  
**Primary AI:** Google Gemini API (`google-genai` SDK with multimodal inputs & structured JSON outputs)

## Architecture

- **`backend/`** — Python + FastAPI + SQLite-backed **Situation Graph** (`nodes` + typed `edges`) + WebSocket live updates (`/ws/situation`).
  - `gemini_engine.py`: Multimodal extraction (text, images, audio, video), duplicate/corroboration/conflict detection, situation synthesis, resource matching explanations, and natural-language coordinator Q&A. Runs live with `GEMINI_API_KEY`, or falls back transparently to a clearly labeled `simulated_fallback` mode for offline testing.
  - `database.py`: Persistent Situation Graph store (clean schema ready for PostgreSQL + PostGIS migration).
  - `test_milestone1.py`: End-to-end Milestone 1 verification script (photo + voice + conflicting text → Situation Graph → resource match → human approval → audit log).
- **`frontend/`** — Next.js + TypeScript + Tailwind CSS + Leaflet dark-mode emergency operations interface.

## Quick Start

### 1. Backend (FastAPI + Gemini Engine)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
# Optional: copy .env.example to .env and add your GEMINI_API_KEY
.\.venv\Scripts\uvicorn main:app --reload --port 8000
```

Verify Milestone 1 pipeline:

```powershell
cd backend
.\.venv\Scripts\python test_milestone1.py
```

### 2. Frontend (Next.js Emergency Operations UI)

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:3000.

## Safety & Reliability Safeguards

- **Reported facts vs AI-inferred assessments** are stored and displayed separately.
- AI **never** automatically marks an incident as verified by a coordinator.
- AI **never** automatically dispatches resources; every assignment requires human approval.
- All synthetic demo incidents and resources are clearly labeled as `SIMULATED`.
- Every important action is recorded in an immutable **Audit Log**.
