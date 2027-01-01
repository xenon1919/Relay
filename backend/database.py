from __future__ import annotations

import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator, Optional


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


class RelayDatabase:
    """SQLite-backed Situation Graph & operational store for RELAY MVP.

    Designed with clear relational + graph semantics so it can be migrated to
    PostgreSQL + PostGIS without changing API contracts.
    """

    def __init__(self, db_path: Path):
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _init_schema(self) -> None:
        with self.connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS reports (
                    id TEXT PRIMARY KEY,
                    text_content TEXT,
                    reporter_label TEXT NOT NULL DEFAULT 'Anonymous Citizen',
                    location_name TEXT,
                    latitude REAL,
                    longitude REAL,
                    category_hint TEXT,
                    media_json TEXT NOT NULL DEFAULT '[]',
                    extraction_json TEXT NOT NULL DEFAULT '{}',
                    analysis_mode TEXT NOT NULL DEFAULT 'simulated_fallback',
                    is_simulated INTEGER NOT NULL DEFAULT 1,
                    linked_incident_id TEXT,
                    relationship_type TEXT,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS incidents (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    category TEXT NOT NULL,
                    description TEXT NOT NULL,
                    location_name TEXT NOT NULL,
                    latitude REAL,
                    longitude REAL,
                    reported_impact TEXT NOT NULL DEFAULT '',
                    assistance_requirements_json TEXT NOT NULL DEFAULT '[]',
                    people_affected INTEGER,
                    people_affected_basis TEXT NOT NULL DEFAULT 'not_reported',
                    road_condition TEXT,
                    urgency_estimate TEXT NOT NULL DEFAULT 'moderate',
                    urgency_rationale TEXT NOT NULL DEFAULT '',
                    verification_state TEXT NOT NULL DEFAULT 'unverified',
                    reported_facts_json TEXT NOT NULL DEFAULT '[]',
                    ai_inferred_json TEXT NOT NULL DEFAULT '[]',
                    missing_information_json TEXT NOT NULL DEFAULT '[]',
                    evidence_json TEXT NOT NULL DEFAULT '[]',
                    report_count INTEGER NOT NULL DEFAULT 1,
                    has_conflict INTEGER NOT NULL DEFAULT 0,
                    is_simulated INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS conflicts (
                    id TEXT PRIMARY KEY,
                    incident_id TEXT NOT NULL,
                    report_a_id TEXT,
                    report_b_id TEXT NOT NULL,
                    conflict_field TEXT NOT NULL,
                    summary TEXT NOT NULL,
                    reasoning TEXT NOT NULL,
                    resolved INTEGER NOT NULL DEFAULT 0,
                    resolution_note TEXT,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS resources (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    type TEXT NOT NULL,
                    organization TEXT NOT NULL,
                    location_name TEXT NOT NULL,
                    latitude REAL NOT NULL,
                    longitude REAL NOT NULL,
                    capacity INTEGER NOT NULL DEFAULT 1,
                    unit TEXT NOT NULL DEFAULT 'people',
                    status TEXT NOT NULL DEFAULT 'available',
                    notes TEXT NOT NULL DEFAULT '',
                    is_simulated INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS assignments (
                    id TEXT PRIMARY KEY,
                    incident_id TEXT NOT NULL,
                    resource_id TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'pending_approval',
                    reason TEXT NOT NULL,
                    recommended_by_ai INTEGER NOT NULL DEFAULT 1,
                    ai_score REAL,
                    ai_explanation TEXT,
                    coordinator_name TEXT,
                    decision_note TEXT,
                    is_simulated INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE,
                    FOREIGN KEY (resource_id) REFERENCES resources(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS graph_nodes (
                    id TEXT PRIMARY KEY,
                    node_type TEXT NOT NULL,
                    label TEXT NOT NULL,
                    metadata_json TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS graph_edges (
                    id TEXT PRIMARY KEY,
                    source_id TEXT NOT NULL,
                    target_id TEXT NOT NULL,
                    relation TEXT NOT NULL,
                    metadata_json TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS audit_log (
                    id TEXT PRIMARY KEY,
                    actor TEXT NOT NULL,
                    action TEXT NOT NULL,
                    entity_type TEXT NOT NULL,
                    entity_id TEXT NOT NULL,
                    details_json TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS situation_snapshots (
                    id TEXT PRIMARY KEY,
                    synthesis_json TEXT NOT NULL,
                    analysis_mode TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    email TEXT UNIQUE NOT NULL,
                    password_hash TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'citizen',
                    is_active INTEGER NOT NULL DEFAULT 1,
                    is_demo INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                """
            )

    def reset_all(self) -> None:
        with self.connect() as conn:
            for table in [
                "graph_edges",
                "graph_nodes",
                "assignments",
                "conflicts",
                "reports",
                "incidents",
                "resources",
                "audit_log",
                "situation_snapshots",
            ]:
                conn.execute(f"DELETE FROM {table};")

    # ── Graph Helpers ──────────────────────────────────────────────────────────

    def upsert_node(
        self, node_id: str, node_type: str, label: str, metadata: Optional[dict[str, Any]] = None
    ) -> None:
        now = utc_now()
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO graph_nodes (id, node_type, label, metadata_json, created_at)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    label = excluded.label,
                    metadata_json = excluded.metadata_json
                """,
                (node_id, node_type, label, json.dumps(metadata or {}), now),
            )

    def add_edge(
        self,
        source_id: str,
        target_id: str,
        relation: str,
        metadata: Optional[dict[str, Any]] = None,
    ) -> None:
        now = utc_now()
        with self.connect() as conn:
            existing = conn.execute(
                "SELECT id FROM graph_edges WHERE source_id = ? AND target_id = ? AND relation = ?",
                (source_id, target_id, relation),
            ).fetchone()
            if existing:
                conn.execute(
                    "UPDATE graph_edges SET metadata_json = ? WHERE id = ?",
                    (json.dumps(metadata or {}), existing["id"]),
                )
            else:
                conn.execute(
                    """
                    INSERT INTO graph_edges (id, source_id, target_id, relation, metadata_json, created_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (new_id("edge"), source_id, target_id, relation, json.dumps(metadata or {}), now),
                )

    def get_situation_graph(self) -> dict[str, Any]:
        with self.connect() as conn:
            nodes = [
                {
                    "id": r["id"],
                    "node_type": r["node_type"],
                    "label": r["label"],
                    "metadata": json.loads(r["metadata_json"]),
                    "created_at": r["created_at"],
                }
                for r in conn.execute("SELECT * FROM graph_nodes ORDER BY created_at ASC").fetchall()
            ]
            edges = [
                {
                    "id": r["id"],
                    "source": r["source_id"],
                    "target": r["target_id"],
                    "relation": r["relation"],
                    "metadata": json.loads(r["metadata_json"]),
                    "created_at": r["created_at"],
                }
                for r in conn.execute("SELECT * FROM graph_edges ORDER BY created_at ASC").fetchall()
            ]
        return {"nodes": nodes, "edges": edges}

    # ── Audit Log ──────────────────────────────────────────────────────────────

    def log_audit(
        self,
        actor: str,
        action: str,
        entity_type: str,
        entity_id: str,
        details: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        entry_id = new_id("aud")
        now = utc_now()
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO audit_log (id, actor, action, entity_type, entity_id, details_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (entry_id, actor, action, entity_type, entity_id, json.dumps(details or {}), now),
            )
        return {
            "id": entry_id,
            "actor": actor,
            "action": action,
            "entity_type": entity_type,
            "entity_id": entity_id,
            "details": details or {},
            "created_at": now,
        }

    def list_audit_log(self, limit: int = 100) -> list[dict[str, Any]]:
        with self.connect() as conn:
            rows = conn.execute(
                "SELECT * FROM audit_log ORDER BY created_at DESC LIMIT ?", (limit,)
            ).fetchall()
        return [
            {
                "id": r["id"],
                "actor": r["actor"],
                "action": r["action"],
                "entity_type": r["entity_type"],
                "entity_id": r["entity_id"],
                "details": json.loads(r["details_json"]),
                "created_at": r["created_at"],
            }
            for r in rows
        ]

    # ── Incidents ──────────────────────────────────────────────────────────────

    def _row_to_incident(self, r: sqlite3.Row) -> dict[str, Any]:
        return {
            "id": r["id"],
            "title": r["title"],
            "category": r["category"],
            "description": r["description"],
            "location_name": r["location_name"],
            "latitude": r["latitude"],
            "longitude": r["longitude"],
            "reported_impact": r["reported_impact"],
            "assistance_requirements": json.loads(r["assistance_requirements_json"]),
            "people_affected": r["people_affected"],
            "people_affected_basis": r["people_affected_basis"],
            "road_condition": r["road_condition"],
            "urgency_estimate": r["urgency_estimate"],
            "urgency_rationale": r["urgency_rationale"],
            "verification_state": r["verification_state"],
            "reported_facts": json.loads(r["reported_facts_json"]),
            "ai_inferred": json.loads(r["ai_inferred_json"]),
            "missing_information": json.loads(r["missing_information_json"]),
            "evidence": json.loads(r["evidence_json"]),
            "report_count": r["report_count"],
            "has_conflict": bool(r["has_conflict"]),
            "is_simulated": bool(r["is_simulated"]),
            "created_at": r["created_at"],
            "updated_at": r["updated_at"],
        }

    def list_incidents(self) -> list[dict[str, Any]]:
        with self.connect() as conn:
            rows = conn.execute("SELECT * FROM incidents ORDER BY updated_at DESC").fetchall()
        return [self._row_to_incident(r) for r in rows]

    def get_incident(self, incident_id: str) -> Optional[dict[str, Any]]:
        with self.connect() as conn:
            r = conn.execute("SELECT * FROM incidents WHERE id = ?", (incident_id,)).fetchone()
        return self._row_to_incident(r) if r else None

    def create_incident(self, data: dict[str, Any]) -> dict[str, Any]:
        inc_id = data.get("id") or new_id("inc")
        now = utc_now()
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO incidents (
                    id, title, category, description, location_name, latitude, longitude,
                    reported_impact, assistance_requirements_json, people_affected,
                    people_affected_basis, road_condition, urgency_estimate, urgency_rationale,
                    verification_state, reported_facts_json, ai_inferred_json,
                    missing_information_json, evidence_json, report_count, has_conflict,
                    is_simulated, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    inc_id,
                    data["title"],
                    data["category"],
                    data["description"],
                    data["location_name"],
                    data.get("latitude"),
                    data.get("longitude"),
                    data.get("reported_impact", ""),
                    json.dumps(data.get("assistance_requirements", [])),
                    data.get("people_affected"),
                    data.get("people_affected_basis", "not_reported"),
                    data.get("road_condition"),
                    data.get("urgency_estimate", "moderate"),
                    data.get("urgency_rationale", ""),
                    data.get("verification_state", "unverified"),
                    json.dumps(data.get("reported_facts", [])),
                    json.dumps(data.get("ai_inferred", [])),
                    json.dumps(data.get("missing_information", [])),
                    json.dumps(data.get("evidence", [])),
                    data.get("report_count", 1),
                    1 if data.get("has_conflict") else 0,
                    1 if data.get("is_simulated", True) else 0,
                    now,
                    now,
                ),
            )
        return self.get_incident(inc_id)  # type: ignore

    def update_incident(self, incident_id: str, updates: dict[str, Any]) -> Optional[dict[str, Any]]:
        current = self.get_incident(incident_id)
        if not current:
            return None
        json_map = {
            "assistance_requirements": "assistance_requirements_json",
            "reported_facts": "reported_facts_json",
            "ai_inferred": "ai_inferred_json",
            "missing_information": "missing_information_json",
            "evidence": "evidence_json",
        }
        cols: list[str] = ["updated_at = ?"]
        vals: list[Any] = [utc_now()]
        for k, v in updates.items():
            if k in json_map:
                cols.append(f"{json_map[k]} = ?")
                vals.append(json.dumps(v))
            elif k in ("has_conflict", "is_simulated"):
                cols.append(f"{k} = ?")
                vals.append(1 if v else 0)
            else:
                cols.append(f"{k} = ?")
                vals.append(v)
        vals.append(incident_id)
        with self.connect() as conn:
            conn.execute(f"UPDATE incidents SET {', '.join(cols)} WHERE id = ?", vals)
        return self.get_incident(incident_id)

    # ── Reports ────────────────────────────────────────────────────────────────

    def _row_to_report(self, r: sqlite3.Row) -> dict[str, Any]:
        return {
            "id": r["id"],
            "text_content": r["text_content"],
            "reporter_label": r["reporter_label"],
            "location_name": r["location_name"],
            "latitude": r["latitude"],
            "longitude": r["longitude"],
            "category_hint": r["category_hint"],
            "media": json.loads(r["media_json"]),
            "extraction": json.loads(r["extraction_json"]),
            "analysis_mode": r["analysis_mode"],
            "is_simulated": bool(r["is_simulated"]),
            "linked_incident_id": r["linked_incident_id"],
            "relationship_type": r["relationship_type"],
            "created_at": r["created_at"],
        }

    def create_report(self, data: dict[str, Any]) -> dict[str, Any]:
        rep_id = data.get("id") or new_id("rep")
        now = utc_now()
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO reports (
                    id, text_content, reporter_label, location_name, latitude, longitude,
                    category_hint, media_json, extraction_json, analysis_mode,
                    is_simulated, linked_incident_id, relationship_type, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    rep_id,
                    data.get("text_content"),
                    data.get("reporter_label", "Anonymous Citizen"),
                    data.get("location_name"),
                    data.get("latitude"),
                    data.get("longitude"),
                    data.get("category_hint"),
                    json.dumps(data.get("media", [])),
                    json.dumps(data.get("extraction", {})),
                    data.get("analysis_mode", "simulated_fallback"),
                    1 if data.get("is_simulated", True) else 0,
                    data.get("linked_incident_id"),
                    data.get("relationship_type"),
                    now,
                ),
            )
        return self.get_report(rep_id)  # type: ignore

    def get_report(self, report_id: str) -> Optional[dict[str, Any]]:
        with self.connect() as conn:
            r = conn.execute("SELECT * FROM reports WHERE id = ?", (report_id,)).fetchone()
        return self._row_to_report(r) if r else None

    def list_reports(self, limit: int = 100) -> list[dict[str, Any]]:
        with self.connect() as conn:
            rows = conn.execute(
                "SELECT * FROM reports ORDER BY created_at DESC LIMIT ?", (limit,)
            ).fetchall()
        return [self._row_to_report(r) for r in rows]

    # ── Conflicts ──────────────────────────────────────────────────────────────

    def create_conflict(
        self,
        incident_id: str,
        report_b_id: str,
        conflict_field: str,
        summary: str,
        reasoning: str,
        report_a_id: Optional[str] = None,
    ) -> dict[str, Any]:
        cid = new_id("cnf")
        now = utc_now()
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO conflicts (
                    id, incident_id, report_a_id, report_b_id, conflict_field,
                    summary, reasoning, resolved, resolution_note, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, ?)
                """,
                (cid, incident_id, report_a_id, report_b_id, conflict_field, summary, reasoning, now),
            )
        return {
            "id": cid,
            "incident_id": incident_id,
            "report_a_id": report_a_id,
            "report_b_id": report_b_id,
            "conflict_field": conflict_field,
            "summary": summary,
            "reasoning": reasoning,
            "resolved": False,
            "resolution_note": None,
            "created_at": now,
        }

    def list_conflicts(self, include_resolved: bool = True) -> list[dict[str, Any]]:
        query = "SELECT * FROM conflicts"
        if not include_resolved:
            query += " WHERE resolved = 0"
        query += " ORDER BY created_at DESC"
        with self.connect() as conn:
            rows = conn.execute(query).fetchall()
        return [
            {
                "id": r["id"],
                "incident_id": r["incident_id"],
                "report_a_id": r["report_a_id"],
                "report_b_id": r["report_b_id"],
                "conflict_field": r["conflict_field"],
                "summary": r["summary"],
                "reasoning": r["reasoning"],
                "resolved": bool(r["resolved"]),
                "resolution_note": r["resolution_note"],
                "created_at": r["created_at"],
            }
            for r in rows
        ]

    def get_conflict(self, conflict_id: str) -> Optional[dict[str, Any]]:
        with self.connect() as conn:
            r = conn.execute("SELECT * FROM conflicts WHERE id = ?", (conflict_id,)).fetchone()
        if not r:
            return None
        return {
            "id": r["id"],
            "incident_id": r["incident_id"],
            "report_a_id": r["report_a_id"],
            "report_b_id": r["report_b_id"],
            "conflict_field": r["conflict_field"],
            "summary": r["summary"],
            "reasoning": r["reasoning"],
            "resolved": bool(r["resolved"]),
            "resolution_note": r["resolution_note"],
            "created_at": r["created_at"],
        }

    def resolve_conflict(self, conflict_id: str, note: str) -> Optional[dict[str, Any]]:
        with self.connect() as conn:
            conn.execute(
                "UPDATE conflicts SET resolved = 1, resolution_note = ? WHERE id = ?",
                (note, conflict_id),
            )
        return self.get_conflict(conflict_id)

    def resolve_incident_conflicts(self, incident_id: str, note: str) -> None:
        with self.connect() as conn:
            conn.execute(
                "UPDATE conflicts SET resolved = 1, resolution_note = ? WHERE incident_id = ? AND resolved = 0",
                (note, incident_id),
            )

    # ── Resources ──────────────────────────────────────────────────────────────

    def _row_to_resource(self, r: sqlite3.Row) -> dict[str, Any]:
        return {
            "id": r["id"],
            "name": r["name"],
            "type": r["type"],
            "organization": r["organization"],
            "location_name": r["location_name"],
            "latitude": r["latitude"],
            "longitude": r["longitude"],
            "capacity": r["capacity"],
            "unit": r["unit"],
            "status": r["status"],
            "notes": r["notes"],
            "is_simulated": bool(r["is_simulated"]),
            "created_at": r["created_at"],
            "updated_at": r["updated_at"],
        }

    def create_resource(self, data: dict[str, Any]) -> dict[str, Any]:
        res_id = data.get("id") or new_id("res")
        now = utc_now()
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO resources (
                    id, name, type, organization, location_name, latitude, longitude,
                    capacity, unit, status, notes, is_simulated, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    res_id,
                    data["name"],
                    data["type"],
                    data["organization"],
                    data["location_name"],
                    data["latitude"],
                    data["longitude"],
                    data.get("capacity", 1),
                    data.get("unit", "people"),
                    data.get("status", "available"),
                    data.get("notes", ""),
                    1 if data.get("is_simulated", True) else 0,
                    now,
                    now,
                ),
            )
        return self.get_resource(res_id)  # type: ignore

    def get_resource(self, resource_id: str) -> Optional[dict[str, Any]]:
        with self.connect() as conn:
            r = conn.execute("SELECT * FROM resources WHERE id = ?", (resource_id,)).fetchone()
        return self._row_to_resource(r) if r else None

    def list_resources(self) -> list[dict[str, Any]]:
        with self.connect() as conn:
            rows = conn.execute("SELECT * FROM resources ORDER BY updated_at DESC").fetchall()
        return [self._row_to_resource(r) for r in rows]

    def update_resource_status(self, resource_id: str, status: str) -> Optional[dict[str, Any]]:
        with self.connect() as conn:
            conn.execute(
                "UPDATE resources SET status = ?, updated_at = ? WHERE id = ?",
                (status, utc_now(), resource_id),
            )
        return self.get_resource(resource_id)

    # ── Assignments ────────────────────────────────────────────────────────────

    def _row_to_assignment(self, r: sqlite3.Row) -> dict[str, Any]:
        return {
            "id": r["id"],
            "incident_id": r["incident_id"],
            "resource_id": r["resource_id"],
            "status": r["status"],
            "reason": r["reason"],
            "recommended_by_ai": bool(r["recommended_by_ai"]),
            "ai_score": r["ai_score"],
            "ai_explanation": r["ai_explanation"],
            "coordinator_name": r["coordinator_name"],
            "decision_note": r["decision_note"],
            "is_simulated": bool(r["is_simulated"]),
            "created_at": r["created_at"],
            "updated_at": r["updated_at"],
        }

    def create_assignment(self, data: dict[str, Any]) -> dict[str, Any]:
        asg_id = data.get("id") or new_id("asg")
        now = utc_now()
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO assignments (
                    id, incident_id, resource_id, status, reason, recommended_by_ai,
                    ai_score, ai_explanation, coordinator_name, decision_note,
                    is_simulated, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    asg_id,
                    data["incident_id"],
                    data["resource_id"],
                    data.get("status", "pending_approval"),
                    data["reason"],
                    1 if data.get("recommended_by_ai", True) else 0,
                    data.get("ai_score"),
                    data.get("ai_explanation"),
                    data.get("coordinator_name"),
                    data.get("decision_note"),
                    1 if data.get("is_simulated", True) else 0,
                    now,
                    now,
                ),
            )
        return self.get_assignment(asg_id)  # type: ignore

    def get_assignment(self, assignment_id: str) -> Optional[dict[str, Any]]:
        with self.connect() as conn:
            r = conn.execute("SELECT * FROM assignments WHERE id = ?", (assignment_id,)).fetchone()
        return self._row_to_assignment(r) if r else None

    def list_assignments(self) -> list[dict[str, Any]]:
        with self.connect() as conn:
            rows = conn.execute("SELECT * FROM assignments ORDER BY updated_at DESC").fetchall()
        return [self._row_to_assignment(r) for r in rows]

    def update_assignment(
        self,
        assignment_id: str,
        status: str,
        coordinator_name: str,
        decision_note: str,
    ) -> Optional[dict[str, Any]]:
        with self.connect() as conn:
            conn.execute(
                """
                UPDATE assignments
                SET status = ?, coordinator_name = ?, decision_note = ?, updated_at = ?
                WHERE id = ?
                """,
                (status, coordinator_name, decision_note, utc_now(), assignment_id),
            )
        return self.get_assignment(assignment_id)

    # ── Situation Snapshots ────────────────────────────────────────────────────

    def save_snapshot(self, synthesis: dict[str, Any], analysis_mode: str) -> dict[str, Any]:
        sid = new_id("sit")
        now = utc_now()
        with self.connect() as conn:
            conn.execute(
                "INSERT INTO situation_snapshots (id, synthesis_json, analysis_mode, created_at) VALUES (?, ?, ?, ?)",
                (sid, json.dumps(synthesis), analysis_mode, now),
            )
        return {"id": sid, "synthesis": synthesis, "analysis_mode": analysis_mode, "created_at": now}

    def get_latest_snapshot(self) -> Optional[dict[str, Any]]:
        with self.connect() as conn:
            r = conn.execute(
                "SELECT * FROM situation_snapshots ORDER BY created_at DESC LIMIT 1"
            ).fetchone()
        if not r:
            return None
        return {
            "id": r["id"],
            "synthesis": json.loads(r["synthesis_json"]),
            "analysis_mode": r["analysis_mode"],
            "created_at": r["created_at"],
        }

    # ── Users & Admin Metrics ──────────────────────────────────────────────────

    def _row_to_user(self, r: sqlite3.Row, include_hash: bool = False) -> dict[str, Any]:
        data = {
            "id": r["id"],
            "name": r["name"],
            "email": r["email"],
            "role": r["role"],
            "is_active": bool(r["is_active"]),
            "is_demo": bool(r["is_demo"]),
            "created_at": r["created_at"],
            "updated_at": r["updated_at"],
        }
        if include_hash:
            data["password_hash"] = r["password_hash"]
        return data

    def create_user(
        self,
        name: str,
        email: str,
        password_hash: str,
        role: str = "citizen",
        is_demo: bool = False,
    ) -> dict[str, Any]:
        uid = new_id("usr")
        now = utc_now()
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO users (id, name, email, password_hash, role, is_active, is_demo, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)
                """,
                (uid, name.strip(), email.strip().lower(), password_hash, role, 1 if is_demo else 0, now, now),
            )
        return self.get_user_by_id(uid)  # type: ignore

    def get_user_by_email(self, email: str, include_hash: bool = False) -> Optional[dict[str, Any]]:
        with self.connect() as conn:
            r = conn.execute(
                "SELECT * FROM users WHERE email = ?", (email.strip().lower(),)
            ).fetchone()
        return self._row_to_user(r, include_hash=include_hash) if r else None

    def get_user_by_id(self, user_id: str) -> Optional[dict[str, Any]]:
        with self.connect() as conn:
            r = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return self._row_to_user(r) if r else None

    def list_users(self) -> list[dict[str, Any]]:
        with self.connect() as conn:
            rows = conn.execute("SELECT * FROM users ORDER BY created_at ASC").fetchall()
        return [self._row_to_user(r) for r in rows]

    def update_user_role(self, user_id: str, role: str) -> Optional[dict[str, Any]]:
        with self.connect() as conn:
            conn.execute(
                "UPDATE users SET role = ?, updated_at = ? WHERE id = ?",
                (role, utc_now(), user_id),
            )
        return self.get_user_by_id(user_id)

    def update_user_status(self, user_id: str, is_active: bool) -> Optional[dict[str, Any]]:
        with self.connect() as conn:
            conn.execute(
                "UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?",
                (1 if is_active else 0, utc_now(), user_id),
            )
        return self.get_user_by_id(user_id)

    def get_table_counts(self) -> dict[str, int]:
        tables = [
            "users",
            "reports",
            "incidents",
            "conflicts",
            "resources",
            "assignments",
            "graph_nodes",
            "graph_edges",
            "audit_log",
        ]
        counts: dict[str, int] = {}
        with self.connect() as conn:
            for t in tables:
                counts[t] = conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
        return counts
