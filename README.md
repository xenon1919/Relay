# RELAY — Multimodal Disaster Intelligence & Response Coordination

> **One-line pitch:** Multimodal disaster intelligence that turns fragmented flood reports into a verified Situation Graph and human-approved team dispatches.

**Hackathon:** Build the Future with the Gemini API (New Year Virtual Hackathon)  
**Focus Area:** Communities and Daily Life  
**Scenario:** Urban flooding (synthetic demo data, clearly labeled as simulated)  
**Primary AI:** Google Gemini API (`gemini-2.5-flash` via `google-genai` SDK on Vertex AI)

### Live Demo URLs (Google Cloud Run)
- **Web App:** https://relay-frontend-1068699861909.us-central1.run.app
- **Command Center:** https://relay-frontend-1068699861909.us-central1.run.app/console
- **Public Reporting:** https://relay-frontend-1068699861909.us-central1.run.app/report
- **Field Teams:** https://relay-frontend-1068699861909.us-central1.run.app/volunteer
- **Backend API & Docs:** https://relay-backend-1068699861909.us-central1.run.app/docs

---

## Why RELAY Is Different

During urban floods, emergency teams don't suffer from a lack of messages—they suffer from **fragmented, duplicated, and contradictory evidence**. RELAY is **not** a passive dashboard or basic chatbot. It maintains a live, typed **Situation Graph** connecting:

`Citizen Report → Incident → Location / Road Condition → Assistance Need ← Proposed Match ← Resource ← Human Approval ← Field Dispatch`

Every incoming photo, voice note, video clip, or text report updates the evolving situation picture, flags contradictions side-by-side, and enforces **human-in-the-loop verification and dispatch approval** backed by role-based access control and a permanent activity log.

```mermaid
flowchart LR
    C["Public Reporting (/report)\nText · Photo · Audio · Video"] --> API["FastAPI Backend"]
    V["Field Teams (/volunteer)\nResources · Live Status"] --> API
    U["Command Center (/console)\nMap · Conflicts · Advisor"] --> API
    A["Admin Portal (/admin)\nUser Roles · DB Metrics"] --> API

    API --> G["Google Gemini 2.5 Flash\n(Structured Extraction · Correlation\nConflict Check · Function Calling)"]
    API --> SG["Situation Graph Store\n(SQLite · PostGIS-ready Schema)"]
    API --> WS["Live WebSocket Broadcast"]
    WS --> U
```

## Core Capabilities

- **Multimodal Incident Intelligence:** Uses Gemini structured JSON outputs (`Pydantic`) to separate directly **reported facts** from **AI-inferred assessments**, explicit affected counts, and missing information.
- **Contradiction & Duplicate Detection:** Correlates new reports against existing incidents. Contradictory observations (e.g., *road impassable* vs. *road passable*) are placed side-by-side for coordinator resolution—never silently overwritten.
- **Operations Advisor (Gemini Function Calling):** Calls 5 read-only Situation Graph tools (`list_active_incidents`, `get_open_conflicts`, `get_available_resources`, `find_matching_resources`, `get_operations_summary`) and displays a transparent **tool trace** with clickable cited incident IDs.
- **Human-in-the-Loop Resource Matching:** Ranks available boats, vehicles, medical kits, shelter beds, and volunteers by suitability, proximity, and capacity with explicit caveats. Every dispatch requires human approval.
- **Guided 6-Step Flood Scenario Player:** Lets reviewers step through a realistic unfolding urban flood from initial report to conflict detection, escalation, and rescue dispatch.
- **Real Auth, RBAC & Admin Portal:** Salted PBKDF2-SHA256 passwords, HS256 JWT sessions, server-enforced roles (`citizen`, `volunteer`, `coordinator`, `admin`), and an admin console for user role management and database metrics.
- **Production Packaging:** Dockerfiles, `docker-compose.yml`, and GitHub Actions CI/CD (backend tests, frontend type-check & build, Docker image validation).

## Demo Accounts

All seeded accounts use password: **`RelayDemo2027!`**

| Role | Email | Workspace | Permissions |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin@relay.demo` | `/admin` | Manage user roles, DB metrics, reset DB, full ops |
| **Coordinator** | `coordinator@relay.demo` | `/console` | Verify incidents, resolve conflicts, approve dispatches |
| **Volunteer** | `volunteer@relay.demo` | `/volunteer` | Register resources, update `en_route` → `on_scene` → `completed` |
| **Citizen** | `citizen@relay.demo` | `/report` | Submit multimodal reports & track verification status |

## Run with Docker

```bash
docker compose up --build
```

- **Landing Page:** http://localhost:3000
- **Command Center:** http://localhost:3000/console
- **Backend API & Docs:** http://localhost:8000/docs

## Run Locally

### 1. Backend (FastAPI + Gemini)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
Copy-Item .env.example .env   # Configure Vertex AI ADC OR GEMINI_API_KEY
.\.venv\Scripts\uvicorn main:app --host 127.0.0.1 --port 8000
```

Verify end-to-end multimodal pipeline & RBAC:

```powershell
cd backend
.\.venv\Scripts\python test_milestone1.py
```

### 2. Frontend (Next.js)

```powershell
cd frontend
npm install
npm run dev
```

## Safety & Reliability Safeguards

- Strict separation between **reported facts** and **AI-inferred assessments**.
- AI **never** automatically marks an incident verified or dispatches resources.
- Explicit source traceability and missing-information indicators on every incident.
- Synthetic flood scenarios and demo records are clearly labeled as simulated.
- Every critical action (verification, conflict resolution, dispatch approval, role change) is recorded in the permanent **Activity Log**.
