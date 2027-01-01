"""End-to-end Milestone 1 verification script for RELAY backend."""
from io import BytesIO
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

from main import app

client = TestClient(app)


def run() -> None:
    print("0. Signing in as admin demo account for RBAC-protected endpoints...")
    login = client.post(
        "/api/auth/login",
        json={"email": "admin@relay.demo", "password": "RelayDemo2027!"},
    )
    assert login.status_code == 200, login.text
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    print("1. Resetting database to clean simulated state...")
    r = client.post("/api/demo/reset", headers=headers)
    assert r.status_code == 200, r.text

    print("2. Submitting flood PHOTO report (Oak Street)...")
    img = Image.new("RGB", (64, 64), color=(30, 80, 140))
    buf = BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)
    r_img = client.post(
        "/api/reports",
        data={
            "text_content": "Flood water rising on Oak Street near the bakery.",
            "reporter_label": "Citizen Photo Reporter",
            "location_name": "Oak Street",
            "latitude": "12.9722",
            "longitude": "77.5938",
        },
        files=[("files", ("oak_flood.png", buf.read(), "image/png"))],
    )
    assert r_img.status_code == 200, r_img.text
    res_img = r_img.json()
    inc_id = res_img["incident"]["id"]
    print(f"   -> Created incident {inc_id}: {res_img['incident']['title']} ({res_img['incident']['verification_state']})")

    print("3. Submitting VOICE/AUDIO report referring to same street...")
    r_aud = client.post(
        "/api/reports",
        data={
            "text_content": "Three families are unable to leave their houses on Oak Street, road is impassable.",
            "reporter_label": "Voice Caller",
            "location_name": "Oak Street",
            "latitude": "12.9723",
            "longitude": "77.5940",
        },
        files=[("files", ("voice_note.wav", b"RIFF0000WAVEfmt ", "audio/wav"))],
    )
    assert r_aud.status_code == 200, r_aud.text
    res_aud = r_aud.json()
    print(f"   -> Relationship: {res_aud['correlation']['relationship_type']}, incident: {res_aud['incident']['id']}, state: {res_aud['incident']['verification_state']}")
    assert res_aud["incident"]["id"] == inc_id, "Expected voice report to correlate with photo incident!"
    assert res_aud["incident"]["verification_state"] == "corroborated"

    print("4. Submitting CONTRADICTORY text report (road passable)...")
    r_cnf = client.post(
        "/api/reports",
        data={
            "text_content": "Oak Street looks passable now, cars are passing slowly.",
            "reporter_label": "Pass-by Driver",
            "location_name": "Oak Street",
            "latitude": "12.9720",
            "longitude": "77.5935",
        },
    )
    assert r_cnf.status_code == 200, r_cnf.text
    res_cnf = r_cnf.json()
    print(f"   -> Relationship: {res_cnf['correlation']['relationship_type']}, conflict: {res_cnf['conflict'] is not None}, state: {res_cnf['incident']['verification_state']}")
    assert res_cnf["conflict"] is not None, "Expected conflict detection!"
    assert res_cnf["incident"]["verification_state"] == "conflicting"

    print("5. Fetching AI resource match recommendations...")
    r_match = client.get(f"/api/incidents/{inc_id}/matches")
    assert r_match.status_code == 200, r_match.text
    top = r_match.json()["matches"][0]
    print(f"   -> Top match: {top['resource_name']} (score={top['score']}, requires_human_approval={top['requires_human_approval']})")

    print("6. Proposing & human-approving assignment...")
    r_asg = client.post(
        "/api/assignments",
        headers=headers,
        json={
            "incident_id": inc_id,
            "resource_id": top["resource_id"],
            "reason": "Evacuate stranded families on Oak Street",
            "ai_score": top["score"],
            "ai_explanation": top["explanation"],
        },
    )
    assert r_asg.status_code == 200, r_asg.text
    asg_id = r_asg.json()["id"]
    r_dec = client.post(
        f"/api/assignments/{asg_id}/decision",
        headers=headers,
        json={"action": "approve", "coordinator_name": "Duty Officer Rao", "note": "Verified boat access via north entry."},
    )
    assert r_dec.status_code == 200, r_dec.text
    assert r_dec.json()["assignment"]["status"] == "approved"

    print("7. Checking Situation Graph & Audit Log...")
    graph = client.get("/api/graph").json()
    audit = client.get("/api/audit").json()
    print(f"   -> Situation Graph: {len(graph['nodes'])} nodes, {len(graph['edges'])} edges")
    print(f"   -> Audit Log entries: {len(audit)}")
    assert len(graph["nodes"]) >= 6
    assert len(graph["edges"]) >= 6
    assert len(audit) >= 4

    print("\nALL MILESTONE 1 BACKEND CHECKS PASSED!")


if __name__ == "__main__":
    run()
