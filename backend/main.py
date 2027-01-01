from __future__ import annotations

import asyncio
import json
import mimetypes
import os
import uuid
from pathlib import Path
from typing import Any, Optional

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from auth import create_access_token, decode_access_token, extract_bearer_token, hash_password, verify_password
from database import RelayDatabase, new_id, utc_now
from gemini_engine import GeminiIntelligenceEngine
from models import (
    AssignmentCreate,
    AssignmentDecision,
    ConflictResolveRequest,
    CoordinatorQueryRequest,
    IncidentStatusUpdate,
    LoginRequest,
    RegisterRequest,
    ResourceCreate,
    UserRoleUpdate,
    UserStatusUpdate,
    VerificationState,
)
from seed_data import DEMO_STEP_META, SIMULATED_RESOURCES, SIMULATED_SCENARIO_REPORTS

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = Path(os.getenv("RELAY_DB_PATH", str(BASE_DIR / "relay.db")))
if not DB_PATH.is_absolute():
    DB_PATH = BASE_DIR / DB_PATH
UPLOAD_DIR = Path(os.getenv("RELAY_UPLOAD_DIR", str(BASE_DIR / "uploads")))
if not UPLOAD_DIR.is_absolute():
    UPLOAD_DIR = BASE_DIR / UPLOAD_DIR
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

db = RelayDatabase(DB_PATH)
engine = GeminiIntelligenceEngine()

app = FastAPI(
    title="RELAY — AI Disaster Intelligence API",
    version="1.0.0",
    description="Multimodal disaster intelligence and human-in-the-loop response coordination.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ConnectionManager:
    def __init__(self) -> None:
        self.active: list[WebSocket] = []

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self.active.append(ws)

    def disconnect(self, ws: WebSocket) -> None:
        if ws in self.active:
            self.active.remove(ws)

    async def broadcast(self, event_type: str, payload: dict[str, Any]) -> None:
        dead: list[WebSocket] = []
        message = json.dumps({"type": event_type, "payload": payload, "timestamp": utc_now()})
        for ws in self.active:
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)


ws_manager = ConnectionManager()


def _ensure_seed_resources() -> None:
    if not db.list_resources():
        for res in SIMULATED_RESOURCES:
            created = db.create_resource(res)
            db.upsert_node(
                created["id"],
                "resource",
                created["name"],
                {"type": created["type"], "status": created["status"], "org": created["organization"]},
            )
            loc_id = f"loc-{created['location_name'].lower().replace(' ', '-')}"
            db.upsert_node(loc_id, "location", created["location_name"], {"lat": created["latitude"], "lon": created["longitude"]})
            db.add_edge(created["id"], loc_id, "STAGED_AT")


_ensure_seed_resources()


def _ensure_seed_users() -> None:
    demo_accounts = [
        ("Admin Operator", "admin@relay.demo", "RelayDemo2027!", "admin"),
        ("Duty Coordinator Rao", "coordinator@relay.demo", "RelayDemo2027!", "coordinator"),
        ("Volunteer Team Lead", "volunteer@relay.demo", "RelayDemo2027!", "volunteer"),
        ("Demo Citizen", "citizen@relay.demo", "RelayDemo2027!", "citizen"),
    ]
    for name, email, pw, role in demo_accounts:
        if not db.get_user_by_email(email):
            db.create_user(name=name, email=email, password_hash=hash_password(pw), role=role, is_demo=True)


_ensure_seed_users()


def get_optional_user(request: Request) -> Optional[dict[str, Any]]:
    token = extract_bearer_token(request)
    if not token:
        return None
    try:
        payload = decode_access_token(token)
        user = db.get_user_by_id(payload.get("sub", ""))
        if not user or not user["is_active"]:
            return None
        return user
    except Exception:
        return None


def get_current_user(request: Request) -> dict[str, Any]:
    user = get_optional_user(request)
    if not user:
        raise HTTPException(status_code=401, detail="Authentication required. Please sign in.")
    return user


def require_roles(*allowed_roles: str):
    def _dep(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        if user["role"] not in allowed_roles:
            raise HTTPException(
                status_code=403,
                detail=f"Requires role: {', '.join(allowed_roles)} (current role: {user['role']}).",
            )
        return user

    return _dep


def _detect_media_type(mime_type: str, filename: str) -> str:
    m = (mime_type or "").lower()
    ext = Path(filename).suffix.lower()
    if m.startswith("image/") or ext in (".jpg", ".jpeg", ".png", ".webp", ".gif"):
        return "image"
    if m.startswith("video/") or ext in (".mp4", ".webm", ".mov", ".avi"):
        return "video"
    if m.startswith("audio/") or ext in (".mp3", ".wav", ".m4a", ".ogg", ".opus", ".aac"):
        return "audio"
    return "text"


def _merge_unique(existing: list[str], additions: list[str]) -> list[str]:
    seen = {x.strip().lower() for x in existing}
    result = list(existing)
    for item in additions:
        cleaned = (item or "").strip()
        if cleaned and cleaned.lower() not in seen:
            seen.add(cleaned.lower())
            result.append(cleaned)
    return result


def _urgency_rank(level: str) -> int:
    return {"low": 1, "moderate": 2, "high": 3, "critical": 4}.get(level, 2)


def _refresh_situation_snapshot() -> dict[str, Any]:
    synthesis, mode = engine.synthesize_situation(
        db.list_incidents(),
        db.list_conflicts(),
        db.list_resources(),
        db.list_assignments(),
    )
    return db.save_snapshot(synthesis, mode)


def process_report_pipeline(
    text_content: str,
    reporter_label: str,
    location_name: Optional[str],
    latitude: Optional[float],
    longitude: Optional[float],
    category_hint: Optional[str],
    media_files: list[dict[str, Any]],
    is_simulated: bool = True,
) -> dict[str, Any]:
    """Core Milestone 1 Intelligence Pipeline.

    1. Multimodal extraction via Gemini (with strict fact vs inference separation).
    2. Correlation against existing incidents for duplicate / corroborate / conflict detection.
    3. Situation Graph update (nodes + typed edges).
    4. Situation synthesis refresh.
    """
    report_id = new_id("rep")
    now = utc_now()

    extraction, analysis_mode = engine.extract_incident_from_report(
        text_content=text_content,
        media_files=media_files,
        location_name=location_name,
        category_hint=category_hint,
        latitude=latitude,
        longitude=longitude,
    )

    existing_incidents = db.list_incidents()
    correlation = engine.correlate_with_existing_incidents(
        extraction=extraction,
        text_content=text_content,
        latitude=latitude,
        longitude=longitude,
        existing_incidents=existing_incidents,
    )

    primary_modality = media_files[0]["media_type"] if media_files else "text"
    evidence_entry = {
        "source_report_id": report_id,
        "modality": primary_modality,
        "excerpt": (text_content[:180] if text_content else f"Attached {len(media_files)} media file(s)"),
        "timestamp": now,
    }

    matched_id = correlation.get("matched_incident_id")
    rel_type = correlation.get("relationship_type", "new_incident")
    is_conflict = bool(correlation.get("is_conflict"))

    conflict_record = None
    if matched_id and rel_type != "new_incident":
        existing = db.get_incident(matched_id)
        if existing:
            new_state = existing["verification_state"]
            if is_conflict:
                new_state = VerificationState.CONFLICTING.value
            elif existing["verification_state"] == VerificationState.UNVERIFIED.value and rel_type in ("corroborates", "updates"):
                new_state = VerificationState.CORROBORATED.value

            # Never let AI overwrite human verification back down unless flagging a new conflict
            if existing["verification_state"] == VerificationState.VERIFIED_BY_COORDINATOR.value and not is_conflict:
                new_state = VerificationState.VERIFIED_BY_COORDINATOR.value

            best_urgency = existing["urgency_estimate"]
            if _urgency_rank(extraction.get("urgency_estimate", "moderate")) > _urgency_rank(best_urgency):
                best_urgency = extraction["urgency_estimate"]

            updated_people = existing["people_affected"]
            updated_basis = existing["people_affected_basis"]
            if extraction.get("people_affected") is not None and (
                updated_people is None or extraction["people_affected"] > updated_people
            ):
                updated_people = extraction["people_affected"]
                updated_basis = extraction.get("people_affected_basis", "explicitly_stated")

            # Do not overwrite road_condition blindly if conflicting; preserve uncertainty
            updated_rc = existing["road_condition"]
            if not is_conflict and extraction.get("road_condition"):
                updated_rc = extraction["road_condition"]

            incident = db.update_incident(
                matched_id,
                {
                    "report_count": existing["report_count"] + 1,
                    "verification_state": new_state,
                    "has_conflict": existing["has_conflict"] or is_conflict,
                    "urgency_estimate": best_urgency,
                    "people_affected": updated_people,
                    "people_affected_basis": updated_basis,
                    "road_condition": updated_rc,
                    "reported_facts": _merge_unique(existing["reported_facts"], extraction.get("reported_facts", [])),
                    "ai_inferred": _merge_unique(existing["ai_inferred"], extraction.get("ai_inferred", [])),
                    "assistance_requirements": _merge_unique(
                        existing["assistance_requirements"], extraction.get("assistance_requirements", [])
                    ),
                    "missing_information": extraction.get("missing_information", existing["missing_information"]),
                    "evidence": existing["evidence"] + [evidence_entry],
                    "latitude": existing["latitude"] if existing["latitude"] is not None else latitude,
                    "longitude": existing["longitude"] if existing["longitude"] is not None else longitude,
                },
            )
            if is_conflict:
                first_rep = existing["evidence"][0]["source_report_id"] if existing["evidence"] else None
                conflict_record = db.create_conflict(
                    incident_id=matched_id,
                    report_a_id=first_rep,
                    report_b_id=report_id,
                    conflict_field=correlation.get("conflict_field") or "observation",
                    summary=correlation.get("conflict_summary") or "Contradictory report detected.",
                    reasoning=correlation.get("reasoning") or "",
                )
            inc_id = matched_id
        else:
            matched_id = None

    if not matched_id:
        resolved_loc = location_name or extraction.get("location_name") or "Unspecified location"
        incident = db.create_incident(
            {
                "title": extraction.get("title", f"Flooding Report at {resolved_loc}"),
                "category": extraction.get("category", "flooding"),
                "description": extraction.get("description", text_content),
                "location_name": resolved_loc,
                "latitude": latitude,
                "longitude": longitude,
                "reported_impact": extraction.get("reported_impact", ""),
                "assistance_requirements": extraction.get("assistance_requirements", []),
                "people_affected": extraction.get("people_affected"),
                "people_affected_basis": extraction.get("people_affected_basis", "not_reported"),
                "road_condition": extraction.get("road_condition"),
                "urgency_estimate": extraction.get("urgency_estimate", "moderate"),
                "urgency_rationale": extraction.get("urgency_rationale", ""),
                "verification_state": VerificationState.UNVERIFIED.value,
                "reported_facts": extraction.get("reported_facts", []),
                "ai_inferred": extraction.get("ai_inferred", []),
                "missing_information": extraction.get("missing_information", []),
                "evidence": [evidence_entry],
                "report_count": 1,
                "has_conflict": False,
                "is_simulated": is_simulated,
            }
        )
        inc_id = incident["id"]
        rel_type = "new_incident"

    # Persist original citizen report with link to incident
    stored_media = [
        {
            "filename": m["filename"],
            "saved_name": m["saved_name"],
            "media_type": m["media_type"],
            "mime_type": m["mime_type"],
            "url": f"/api/uploads/{m['saved_name']}",
        }
        for m in media_files
    ]
    report = db.create_report(
        {
            "id": report_id,
            "text_content": text_content,
            "reporter_label": reporter_label,
            "location_name": location_name or extraction.get("location_name"),
            "latitude": latitude,
            "longitude": longitude,
            "category_hint": category_hint,
            "media": stored_media,
            "extraction": extraction,
            "analysis_mode": analysis_mode,
            "is_simulated": is_simulated,
            "linked_incident_id": inc_id,
            "relationship_type": rel_type,
        }
    )

    # Update Situation Graph nodes & edges
    rep_label_short = f"{primary_modality.title()} Report ({reporter_label[:24]})"
    db.upsert_node(
        report_id,
        "report",
        rep_label_short,
        {"modality": primary_modality, "analysis_mode": analysis_mode},
    )
    db.upsert_node(
        inc_id,
        "incident",
        incident["title"],
        {
            "category": incident["category"],
            "verification_state": incident["verification_state"],
            "urgency": incident["urgency_estimate"],
            "has_conflict": incident["has_conflict"],
        },
    )
    edge_relation = {
        "new_incident": "REPORTS",
        "duplicate": "DUPLICATE_OF",
        "corroborates": "CORROBORATES",
        "updates": "UPDATES",
        "conflicts_with": "CONFLICTS_WITH",
    }.get(rel_type, "REPORTS")
    db.add_edge(report_id, inc_id, edge_relation, {"similarity": correlation.get("similarity_score", 0.0)})

    loc_name = incident["location_name"]
    loc_id = f"loc-{loc_name.lower().replace(' ', '-')}"
    db.upsert_node(loc_id, "location", loc_name, {"lat": incident["latitude"], "lon": incident["longitude"]})
    db.add_edge(inc_id, loc_id, "AFFECTS")

    if extraction.get("road_condition"):
        rc_id = f"rc-{loc_name.lower().replace(' ', '-')}"
        db.upsert_node(
            rc_id,
            "road_condition",
            f"{loc_name}: {extraction['road_condition']}",
            {"condition": extraction["road_condition"], "conflict": is_conflict},
        )
        db.add_edge(report_id, rc_id, "OBSERVES")
        db.add_edge(inc_id, rc_id, "HAS_CONDITION")

    for req in extraction.get("assistance_requirements", []):
        req_id = f"req-{inc_id}-{req.lower().replace(' ', '-')[:20]}"
        db.upsert_node(req_id, "assistance_request", req.title(), {"incident_id": inc_id})
        db.add_edge(inc_id, req_id, "REQUIRES")

    db.log_audit(
        actor=reporter_label,
        action=f"report_processed_{rel_type}",
        entity_type="incident",
        entity_id=inc_id,
        details={
            "report_id": report_id,
            "analysis_mode": analysis_mode,
            "is_conflict": is_conflict,
            "relationship_type": rel_type,
        },
    )

    snapshot = _refresh_situation_snapshot()
    return {
        "report": report,
        "incident": incident,
        "correlation": correlation,
        "conflict": conflict_record,
        "analysis_mode": analysis_mode,
        "situation_snapshot": snapshot,
    }


# ── API Endpoints ──────────────────────────────────────────────────────────────

@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "product": "RELAY",
        "version": "1.0.0",
        "ai_engine": engine.status_info(),
        "is_simulated_demo": True,
    }


# ── Authentication & Admin RBAC ────────────────────────────────────────────────

@app.post("/api/auth/register")
def register_user(body: RegisterRequest) -> dict[str, Any]:
    existing = db.get_user_by_email(body.email)
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    # Self-registration always gets lowest-privilege citizen role.
    user = db.create_user(
        name=body.name,
        email=body.email,
        password_hash=hash_password(body.password),
        role="citizen",
        is_demo=False,
    )
    token = create_access_token(user["id"], user["email"], user["role"], user["name"])
    db.log_audit(actor=user["email"], action="user_registered", entity_type="user", entity_id=user["id"])
    return {"access_token": token, "token_type": "bearer", "user": user}


@app.post("/api/auth/login")
def login_user(body: LoginRequest) -> dict[str, Any]:
    user = db.get_user_by_email(body.email, include_hash=True)
    if not user or not verify_password(body.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    if not user["is_active"]:
        raise HTTPException(status_code=403, detail="Account has been deactivated by an administrator.")
    token = create_access_token(user["id"], user["email"], user["role"], user["name"])
    safe_user = {k: v for k, v in user.items() if k != "password_hash"}
    db.log_audit(actor=safe_user["email"], action="user_login", entity_type="user", entity_id=safe_user["id"])
    return {"access_token": token, "token_type": "bearer", "user": safe_user}


@app.get("/api/auth/me")
def get_me(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    return {"user": user}


@app.get("/api/admin/overview")
def admin_overview(admin: dict[str, Any] = Depends(require_roles("admin"))) -> dict[str, Any]:
    users = db.list_users()
    role_counts: dict[str, int] = {}
    for u in users:
        role_counts[u["role"]] = role_counts.get(u["role"], 0) + 1
    return {
        "database_engine": "SQLite (PostGIS-ready schema)",
        "database_path": str(DB_PATH.name),
        "table_counts": db.get_table_counts(),
        "user_role_counts": role_counts,
        "active_ws_connections": len(ws_manager.active),
        "ai_engine": engine.status_info(),
        "requested_by": admin["email"],
    }


@app.get("/api/admin/users")
def admin_list_users(_: dict[str, Any] = Depends(require_roles("admin"))) -> list[dict[str, Any]]:
    return db.list_users()


@app.patch("/api/admin/users/{user_id}/role")
def admin_update_role(
    user_id: str,
    body: UserRoleUpdate,
    admin: dict[str, Any] = Depends(require_roles("admin")),
) -> dict[str, Any]:
    target = db.get_user_by_id(user_id)
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    updated = db.update_user_role(user_id, body.role.value)
    db.log_audit(
        actor=admin["email"],
        action="user_role_changed",
        entity_type="user",
        entity_id=user_id,
        details={"previous_role": target["role"], "new_role": body.role.value},
    )
    return {"user": updated}


@app.patch("/api/admin/users/{user_id}/status")
def admin_update_status(
    user_id: str,
    body: UserStatusUpdate,
    admin: dict[str, Any] = Depends(require_roles("admin")),
) -> dict[str, Any]:
    target = db.get_user_by_id(user_id)
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if target["id"] == admin["id"] and not body.is_active:
        raise HTTPException(status_code=400, detail="You cannot deactivate your own admin account.")
    updated = db.update_user_status(user_id, body.is_active)
    db.log_audit(
        actor=admin["email"],
        action="user_status_changed",
        entity_type="user",
        entity_id=user_id,
        details={"is_active": body.is_active},
    )
    return {"user": updated}


@app.get("/api/state")
def get_full_state() -> dict[str, Any]:
    snapshot = db.get_latest_snapshot() or _refresh_situation_snapshot()
    return {
        "ai_engine": engine.status_info(),
        "incidents": db.list_incidents(),
        "reports": db.list_reports(),
        "conflicts": db.list_conflicts(),
        "resources": db.list_resources(),
        "assignments": db.list_assignments(),
        "graph": db.get_situation_graph(),
        "situation": snapshot,
        "audit_log": db.list_audit_log(50),
    }


@app.post("/api/reports")
async def submit_report(
    text_content: str = Form(""),
    reporter_label: str = Form("Anonymous Citizen"),
    location_name: str = Form(""),
    latitude: Optional[float] = Form(None),
    longitude: Optional[float] = Form(None),
    category_hint: str = Form(""),
    is_simulated: bool = Form(True),
    files: list[UploadFile] = File(default=[]),
) -> dict[str, Any]:
    saved_media: list[dict[str, Any]] = []
    for f in files:
        if not f.filename:
            continue
        ext = Path(f.filename).suffix.lower() or ".bin"
        saved_name = f"{uuid.uuid4().hex[:12]}{ext}"
        target = UPLOAD_DIR / saved_name
        data = await f.read()
        target.write_bytes(data)
        mime_type = f.content_type or mimetypes.guess_type(f.filename)[0] or "application/octet-stream"
        saved_media.append(
            {
                "filename": f.filename,
                "saved_name": saved_name,
                "path": str(target),
                "mime_type": mime_type,
                "media_type": _detect_media_type(mime_type, f.filename),
            }
        )

    if not text_content.strip() and not saved_media:
        raise HTTPException(status_code=400, detail="Provide a text description or attach at least one media file.")

    result = process_report_pipeline(
        text_content=text_content.strip(),
        reporter_label=reporter_label.strip() or "Anonymous Citizen",
        location_name=location_name.strip() or None,
        latitude=latitude,
        longitude=longitude,
        category_hint=category_hint.strip() or None,
        media_files=saved_media,
        is_simulated=is_simulated,
    )
    await ws_manager.broadcast("report_processed", {"incident_id": result["incident"]["id"], "report_id": result["report"]["id"]})
    return result


@app.get("/api/uploads/{filename}")
def get_upload(filename: str) -> FileResponse:
    safe = Path(filename).name
    target = UPLOAD_DIR / safe
    if not target.exists():
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(target)


@app.get("/api/incidents")
def list_incidents() -> list[dict[str, Any]]:
    return db.list_incidents()


@app.get("/api/incidents/{incident_id}/matches")
def get_resource_matches(incident_id: str) -> dict[str, Any]:
    inc = db.get_incident(incident_id)
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found")
    matches = engine.rank_resource_matches(inc, db.list_resources())
    return {"incident_id": incident_id, "matches": matches, "analysis_mode": engine.mode}


@app.patch("/api/incidents/{incident_id}/verify")
async def verify_incident(
    incident_id: str,
    body: IncidentStatusUpdate,
    user: dict[str, Any] = Depends(require_roles("coordinator", "admin")),
) -> dict[str, Any]:
    body.coordinator_name = user["name"]
    inc = db.get_incident(incident_id)
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found")

    updates: dict[str, Any] = {"verification_state": body.verification_state.value}
    if body.verification_state in (VerificationState.VERIFIED_BY_COORDINATOR, VerificationState.RESOLVED):
        updates["has_conflict"] = False
        db.resolve_incident_conflicts(incident_id, body.note or f"Marked {body.verification_state.value} by {body.coordinator_name}")

    updated = db.update_incident(incident_id, updates)
    db.upsert_node(
        incident_id,
        "incident",
        updated["title"],
        {
            "category": updated["category"],
            "verification_state": updated["verification_state"],
            "urgency": updated["urgency_estimate"],
            "has_conflict": updated["has_conflict"],
        },
    )
    db.log_audit(
        actor=body.coordinator_name,
        action=f"incident_{body.verification_state.value}",
        entity_type="incident",
        entity_id=incident_id,
        details={"note": body.note, "previous_state": inc["verification_state"]},
    )
    snapshot = _refresh_situation_snapshot()
    await ws_manager.broadcast("incident_updated", {"incident_id": incident_id})
    return {"incident": updated, "situation": snapshot}


@app.get("/api/resources")
def list_resources() -> list[dict[str, Any]]:
    return db.list_resources()


@app.post("/api/resources")
async def create_resource(
    body: ResourceCreate,
    user: dict[str, Any] = Depends(require_roles("volunteer", "coordinator", "admin")),
) -> dict[str, Any]:
    created = db.create_resource(body.model_dump())
    db.upsert_node(
        created["id"],
        "resource",
        created["name"],
        {"type": created["type"], "status": created["status"], "org": created["organization"]},
    )
    loc_id = f"loc-{created['location_name'].lower().replace(' ', '-')}"
    db.upsert_node(loc_id, "location", created["location_name"], {"lat": created["latitude"], "lon": created["longitude"]})
    db.add_edge(created["id"], loc_id, "STAGED_AT")
    db.log_audit(
        actor=created["organization"],
        action="resource_registered",
        entity_type="resource",
        entity_id=created["id"],
        details={"type": created["type"], "capacity": created["capacity"]},
    )
    await ws_manager.broadcast("resource_created", {"resource_id": created["id"]})
    return created


@app.get("/api/assignments")
def list_assignments() -> list[dict[str, Any]]:
    return db.list_assignments()


@app.post("/api/assignments")
async def create_assignment(
    body: AssignmentCreate,
    user: dict[str, Any] = Depends(require_roles("coordinator", "admin")),
) -> dict[str, Any]:
    body.coordinator_name = user["name"]
    inc = db.get_incident(body.incident_id)
    res = db.get_resource(body.resource_id)
    if not inc or not res:
        raise HTTPException(status_code=404, detail="Incident or resource not found")

    asg = db.create_assignment(
        {
            "incident_id": body.incident_id,
            "resource_id": body.resource_id,
            "status": "pending_approval",
            "reason": body.reason,
            "recommended_by_ai": body.recommended_by_ai,
            "ai_score": body.ai_score,
            "ai_explanation": body.ai_explanation,
            "coordinator_name": body.coordinator_name,
        }
    )
    db.upsert_node(asg["id"], "assignment", f"Assign {res['name']}", {"status": "pending_approval"})
    db.add_edge(res["id"], asg["id"], "PROPOSED_FOR")
    db.add_edge(asg["id"], inc["id"], "TARGETS")
    db.log_audit(
        actor=body.coordinator_name,
        action="assignment_proposed",
        entity_type="assignment",
        entity_id=asg["id"],
        details={"incident_id": inc["id"], "resource_id": res["id"], "ai_score": body.ai_score},
    )
    await ws_manager.broadcast("assignment_created", {"assignment_id": asg["id"]})
    return asg


@app.post("/api/assignments/{assignment_id}/decision")
async def decide_assignment(
    assignment_id: str,
    body: AssignmentDecision,
    user: dict[str, Any] = Depends(require_roles("volunteer", "coordinator", "admin")),
) -> dict[str, Any]:
    if body.action in ("approve", "reject") and user["role"] not in ("coordinator", "admin"):
        raise HTTPException(
            status_code=403,
            detail="Only coordinators or admins can approve or reject resource dispatch.",
        )
    body.coordinator_name = user["name"]
    asg = db.get_assignment(assignment_id)
    if not asg:
        raise HTTPException(status_code=404, detail="Assignment not found")

    status_map = {
        "approve": "approved",
        "reject": "rejected",
        "en_route": "en_route",
        "on_scene": "on_scene",
        "complete": "completed",
    }
    new_status = status_map[body.action]
    updated = db.update_assignment(assignment_id, new_status, body.coordinator_name, body.note)

    if body.action in ("approve", "en_route", "on_scene"):
        db.update_resource_status(asg["resource_id"], "assigned")
    elif body.action in ("reject", "complete"):
        db.update_resource_status(asg["resource_id"], "available")

    if body.action == "approve":
        approval_id = f"apr-{assignment_id}"
        db.upsert_node(approval_id, "approval", f"Approved by {body.coordinator_name}", {"note": body.note})
        db.add_edge(approval_id, assignment_id, "AUTHORIZES")
    db.upsert_node(assignment_id, "assignment", f"Assignment ({new_status})", {"status": new_status})

    db.log_audit(
        actor=body.coordinator_name,
        action=f"assignment_{body.action}",
        entity_type="assignment",
        entity_id=assignment_id,
        details={"incident_id": asg["incident_id"], "resource_id": asg["resource_id"], "note": body.note},
    )
    snapshot = _refresh_situation_snapshot()
    await ws_manager.broadcast("assignment_updated", {"assignment_id": assignment_id, "status": new_status})
    return {"assignment": updated, "situation": snapshot}


@app.get("/api/conflicts")
def list_conflicts(include_resolved: bool = True) -> list[dict[str, Any]]:
    return db.list_conflicts(include_resolved=include_resolved)


@app.post("/api/conflicts/{conflict_id}/resolve")
async def resolve_conflict_endpoint(
    conflict_id: str,
    body: ConflictResolveRequest,
    user: dict[str, Any] = Depends(require_roles("coordinator", "admin")),
) -> dict[str, Any]:
    body.coordinator_name = user["name"]
    conflict = db.get_conflict(conflict_id)
    if not conflict:
        raise HTTPException(status_code=404, detail="Conflict not found")

    inc_id = conflict["incident_id"]
    inc = db.get_incident(inc_id)
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found")

    note_text = body.note.strip()
    if body.chosen_report_id:
        note_text = note_text or f"Accepted evidence from {body.chosen_report_id}"
    note_text = note_text or f"Resolved by {body.coordinator_name}"

    resolved_conflict = db.resolve_conflict(conflict_id, note_text)

    # Check if any other unresolved conflicts remain on this incident
    remaining = [c for c in db.list_conflicts(include_resolved=False) if c["incident_id"] == inc_id]

    updates: dict[str, Any] = {"has_conflict": len(remaining) > 0}
    if body.resolved_value and conflict["conflict_field"] == "road_condition":
        updates["road_condition"] = body.resolved_value
    elif body.chosen_report_id and conflict["conflict_field"] == "road_condition":
        chosen_rep = db.get_report(body.chosen_report_id)
        if chosen_rep:
            ext_rc = chosen_rep.get("extraction", {}).get("road_condition")
            if ext_rc:
                updates["road_condition"] = ext_rc

    if len(remaining) == 0:
        if body.mark_incident_verified:
            updates["verification_state"] = VerificationState.VERIFIED_BY_COORDINATOR.value
        elif inc["verification_state"] == VerificationState.CONFLICTING.value:
            updates["verification_state"] = VerificationState.CORROBORATED.value

    updated_inc = db.update_incident(inc_id, updates)
    db.upsert_node(
        inc_id,
        "incident",
        updated_inc["title"],
        {
            "category": updated_inc["category"],
            "verification_state": updated_inc["verification_state"],
            "urgency": updated_inc["urgency_estimate"],
            "has_conflict": updated_inc["has_conflict"],
        },
    )

    if updates.get("road_condition"):
        rc_id = f"rc-{updated_inc['location_name'].lower().replace(' ', '-')}"
        db.upsert_node(
            rc_id,
            "road_condition",
            f"{updated_inc['location_name']}: {updates['road_condition']}",
            {"condition": updates["road_condition"], "conflict": updated_inc["has_conflict"]},
        )

    db.log_audit(
        actor=body.coordinator_name,
        action="conflict_resolved",
        entity_type="conflict",
        entity_id=conflict_id,
        details={
            "incident_id": inc_id,
            "chosen_report_id": body.chosen_report_id,
            "resolved_value": updates.get("road_condition"),
            "remaining_conflicts": len(remaining),
            "note": note_text,
        },
    )

    snapshot = _refresh_situation_snapshot()
    await ws_manager.broadcast("conflict_resolved", {"conflict_id": conflict_id, "incident_id": inc_id})
    return {"conflict": resolved_conflict, "incident": updated_inc, "situation": snapshot}


@app.get("/api/graph")
def get_graph() -> dict[str, Any]:
    return db.get_situation_graph()


@app.get("/api/audit")
def get_audit() -> list[dict[str, Any]]:
    return db.list_audit_log(100)


@app.post("/api/query")
def query_situation(body: CoordinatorQueryRequest) -> dict[str, Any]:
    return engine.answer_coordinator_query(
        body.question,
        db.list_incidents(),
        db.list_conflicts(),
        db.list_resources(),
        db.list_assignments(),
    )


@app.get("/api/demo/steps")
def get_demo_steps() -> list[dict[str, Any]]:
    return DEMO_STEP_META


@app.post("/api/demo/step/{step_index}")
async def run_demo_step(step_index: int) -> dict[str, Any]:
    if step_index < 0 or step_index >= len(SIMULATED_SCENARIO_REPORTS):
        raise HTTPException(status_code=404, detail="Invalid demo step index")
    rep = SIMULATED_SCENARIO_REPORTS[step_index]
    res = await asyncio.to_thread(
        process_report_pipeline,
        text_content=rep["text_content"],
        reporter_label=rep["reporter_label"],
        location_name=rep["location_name"],
        latitude=rep["latitude"],
        longitude=rep["longitude"],
        category_hint=rep["category_hint"],
        media_files=[],
        is_simulated=True,
    )
    await ws_manager.broadcast(
        "report_processed",
        {"incident_id": res["incident"]["id"], "step": step_index},
    )
    return {
        "step": step_index,
        "meta": DEMO_STEP_META[step_index],
        "result": res,
    }


@app.post("/api/demo/load")
async def load_simulated_scenario() -> dict[str, Any]:
    db.reset_all()
    _ensure_seed_resources()
    await ws_manager.broadcast("scenario_reset", {})
    results = []
    for rep in SIMULATED_SCENARIO_REPORTS:
        res = await asyncio.to_thread(
            process_report_pipeline,
            text_content=rep["text_content"],
            reporter_label=rep["reporter_label"],
            location_name=rep["location_name"],
            latitude=rep["latitude"],
            longitude=rep["longitude"],
            category_hint=rep["category_hint"],
            media_files=[],
            is_simulated=True,
        )
        results.append(res["incident"]["id"])
        await ws_manager.broadcast("report_processed", {"incident_id": res["incident"]["id"]})
    await ws_manager.broadcast("scenario_loaded", {"count": len(results)})
    return {"loaded_reports": len(results), "state": get_full_state()}


@app.post("/api/demo/reset")
async def reset_demo(user: dict[str, Any] = Depends(require_roles("admin"))) -> dict[str, Any]:
    db.reset_all()
    _ensure_seed_resources()
    _refresh_situation_snapshot()
    db.log_audit(actor=user["email"], action="database_reset", entity_type="system", entity_id="relay.db")
    await ws_manager.broadcast("scenario_reset", {})
    return {"status": "reset", "state": get_full_state()}


@app.websocket("/ws/situation")
async def websocket_endpoint(ws: WebSocket) -> None:
    await ws_manager.connect(ws)
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(ws)
