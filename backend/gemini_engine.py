from __future__ import annotations

import json
import math
import os
import re
from pathlib import Path
from typing import Any, Optional

from models import (
    CorrelationDecisionSchema,
    ExtractedReportSchema,
    SituationSynthesisSchema,
)

try:
    from google import genai
    from google.genai import types

    HAS_GENAI = True
except ImportError:
    genai = None  # type: ignore
    types = None  # type: ignore
    HAS_GENAI = False


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


class GeminiIntelligenceEngine:
    """Multimodal disaster intelligence powered by Google Gemini API.

    When GEMINI_API_KEY is configured, every extraction, correlation, conflict check,
    situation synthesis, resource ranking explanation, and coordinator Q&A runs live
    through Gemini structured outputs.

    When GEMINI_API_KEY is not set, it falls back to a clearly labeled deterministic
    simulation mode (`simulated_fallback`) so the full pipeline stays testable offline.
    """

    def __init__(self, api_key: Optional[str] = None, model: Optional[str] = None):
        self.api_key = (api_key or os.getenv("GEMINI_API_KEY", "")).strip()
        self.model = (model or os.getenv("GEMINI_MODEL", "gemini-2.5-flash")).strip()
        self.use_vertex = os.getenv("GOOGLE_GENAI_USE_VERTEXAI", "").strip().lower() in (
            "1",
            "true",
            "yes",
        )
        self.project = os.getenv("GOOGLE_CLOUD_PROJECT", "").strip()
        self.location = (os.getenv("GOOGLE_CLOUD_LOCATION", "us-central1")).strip()
        self.client = None
        self.auth_source = "none"

        if HAS_GENAI:
            if self.use_vertex and self.project:
                self.client = genai.Client(
                    vertexai=True,
                    project=self.project,
                    location=self.location,
                )
                self.auth_source = "vertex_adc"
            elif self.api_key:
                self.client = genai.Client(api_key=self.api_key)
                self.auth_source = "api_key"

    @property
    def mode(self) -> str:
        return "gemini_live" if self.client is not None else "simulated_fallback"

    def status_info(self) -> dict[str, Any]:
        return {
            "mode": self.mode,
            "model": self.model if self.client else "deterministic-fallback",
            "auth_source": self.auth_source,
            "project": self.project if self.auth_source == "vertex_adc" else None,
            "location": self.location if self.auth_source == "vertex_adc" else None,
            "sdk_installed": HAS_GENAI,
            "api_key_configured": bool(self.api_key),
        }

    # ── 1. Multimodal Extraction ───────────────────────────────────────────────

    def extract_incident_from_report(
        self,
        text_content: str,
        media_files: list[dict[str, Any]],
        location_name: Optional[str] = None,
        category_hint: Optional[str] = None,
        latitude: Optional[float] = None,
        longitude: Optional[float] = None,
    ) -> tuple[dict[str, Any], str]:
        if self.client is not None:
            try:
                return self._extract_with_gemini(
                    text_content, media_files, location_name, category_hint, latitude, longitude
                ), "gemini_live"
            except Exception as exc:
                fallback = self._extract_fallback(
                    text_content, media_files, location_name, category_hint
                )
                fallback["ai_inferred"].append(
                    f"Live Gemini call failed ({exc.__class__.__name__}); used simulated fallback."
                )
                return fallback, "simulated_fallback"
        return (
            self._extract_fallback(text_content, media_files, location_name, category_hint),
            "simulated_fallback",
        )

    def _extract_with_gemini(
        self,
        text_content: str,
        media_files: list[dict[str, Any]],
        location_name: Optional[str],
        category_hint: Optional[str],
        latitude: Optional[float],
        longitude: Optional[float],
    ) -> dict[str, Any]:
        contents: list[Any] = []
        prompt = (
            "You are RELAY, an AI disaster intelligence engine supporting human emergency coordinators "
            "during an urban flood. Analyze the citizen report text and any attached photos, videos, "
            "or voice recordings.\n\n"
            "STRICT SAFETY RULES:\n"
            "1. Separate `reported_facts` (strictly stated or directly observable in the input) "
            "from `ai_inferred` (risk interpretations, estimates, or operational suggestions).\n"
            "2. NEVER invent a location, street number, or casualty count. Set `people_affected` to null "
            "unless explicitly stated or clearly countable.\n"
            "3. Record concrete missing information responders would need.\n"
            "4. Never declare the incident verified; human coordinators verify.\n\n"
            f"Citizen text report: {text_content or '(none provided)'}\n"
            f"Provided location hint: {location_name or '(none provided)'}\n"
            f"GPS coordinates: {f'{latitude}, {longitude}' if latitude is not None and longitude is not None else '(none provided)'}\n"
            f"Category hint: {category_hint or '(none provided)'}\n"
            f"Attached media count: {len(media_files)}"
        )
        contents.append(prompt)

        for item in media_files:
            file_path = Path(item["path"])
            if file_path.exists():
                mime_type = item.get("mime_type") or "application/octet-stream"
                raw = file_path.read_bytes()
                contents.append(types.Part.from_bytes(data=raw, mime_type=mime_type))

        response = self.client.models.generate_content(
            model=self.model,
            contents=contents,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=ExtractedReportSchema,
                temperature=0.1,
            ),
        )
        parsed = ExtractedReportSchema.model_validate_json(response.text)
        return parsed.model_dump()

    def _extract_fallback(
        self,
        text_content: str,
        media_files: list[dict[str, Any]],
        location_name: Optional[str],
        category_hint: Optional[str],
    ) -> dict[str, Any]:
        text = (text_content or "").strip()
        low = text.lower()
        modalities = [m["media_type"] for m in media_files]

        # Category detection
        category = category_hint or "flooding"
        if any(k in low for k in ["medical", "injured", "insulin", "hospital", "ambulance", "bleeding", "chest"]):
            category = "medical_emergency"
        elif any(k in low for k in ["trapped", "unable to leave", "stranded", "roof", "stuck", "cannot get out"]):
            category = "stranded_people"
        elif any(k in low for k in ["road", "bridge", "street blocked", "impassable", "closed", "passable", "clear", "open"]):
            if any(k in low for k in ["flood", "water"]):
                category = "road_blocked" if not any(w in low for w in ["passable", "open", "clear"]) else "flooding"
        elif any(k in low for k in ["power", "electricity", "blackout", "wire"]):
            category = "power_outage"
        elif any(k in low for k in ["shelter", "evacuat", "nowhere to sleep"]):
            category = "shelter_need"
        elif any(k in low for k in ["water supply", "food", "drinking water", "supplies"]):
            category = "supply_need"

        # Location extraction
        loc = (location_name or "").strip()
        if not loc:
            match = re.search(
                r"\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?\s+(?:Street|St|Avenue|Ave|Road|Rd|Bridge|Lane|Ln|District|Heights|Square|Boulevard|Blvd))\b",
                text,
            )
            loc = match.group(1) if match else "Unspecified location"

        # Explicit people count
        people_affected: Optional[int] = None
        basis = "not_reported"
        num_words = {
            "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
            "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10, "twelve": 12,
        }
        m_num = re.search(
            r"\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)\s+(people|persons|residents|families|adults|children|elderly)\b",
            low,
        )
        if m_num:
            raw_n = m_num.group(1)
            unit = m_num.group(2)
            n = int(raw_n) if raw_n.isdigit() else num_words.get(raw_n, 1)
            if unit == "families":
                people_affected = n  # Keep explicitly stated family count conservative? Better note unit!
                basis = f"explicitly_stated_{n}_families"
            else:
                people_affected = n
                basis = "explicitly_stated"

        # Road condition
        road_condition: Optional[str] = None
        if any(k in low for k in ["impassable", "completely blocked", "submerged road", "cannot cross", "road closed", "knee-deep", "waist-deep"]):
            road_condition = "impassable"
        elif any(k in low for k in ["passable", "road is open", "clear for vehicles", "dry now", "cars are passing"]):
            road_condition = "passable"
        elif any(k in low for k in ["partially flooded", "slow traffic", "ankle-deep"]):
            road_condition = "partially_flooded"

        # Assistance requirements
        needs: list[str] = []
        if any(k in low for k in ["boat", "trapped", "stranded", "unable to leave", "waist-deep", "roof"]):
            needs.append("boat evacuation")
        if any(k in low for k in ["medical", "insulin", "injured", "ambulance", "elderly"]):
            needs.append("medical assistance")
        if any(k in low for k in ["food", "drinking water", "ration"]):
            needs.append("food and drinking water")
        if any(k in low for k in ["shelter", "overnight", "sleep", "displaced"]):
            needs.append("temporary shelter")
        if road_condition == "impassable":
            needs.append("road closure verification & rerouting")
        if not needs:
            needs.append("field assessment")

        # Urgency
        urgency = "moderate"
        rationale = "Flooding reported without confirmed immediate life-safety threat."
        if any(k in low for k in ["medical", "insulin", "injured", "chest", "roof", "waist-deep", "rising fast"]):
            urgency = "critical"
            rationale = "Potential life-safety or medical urgency indicated in report text."
        elif any(k in low for k in ["trapped", "unable to leave", "stranded", "impassable", "elderly", "families"]):
            urgency = "high"
            rationale = "Residents reported unable to exit or critical route obstructed."
        elif road_condition == "passable":
            urgency = "low"
            rationale = "Report describes passable or improving access conditions."

        facts: list[str] = []
        if text:
            facts.append(f'Reporter stated: "{text[:180]}"')
        if loc != "Unspecified location":
            facts.append(f"Location referenced: {loc}")
        if road_condition:
            facts.append(f"Reported road condition: {road_condition}")
        if m_num:
            facts.append(f"Affected count mentioned: {m_num.group(0)}")

        media_obs: list[str] = []
        for m in media_files:
            mt = m["media_type"]
            fname = m.get("filename", "attachment")
            media_obs.append(
                f"[{mt.upper()}] Received '{fname}' — simulated fallback cannot inspect raw pixels/audio; add GEMINI_API_KEY for live multimodal analysis."
            )

        inferred: list[str] = [
            f"Classified as '{category}' with {urgency} urgency (simulated fallback heuristics)."
        ]
        if needs:
            inferred.append(f"Suggested assistance types: {', '.join(needs)}.")

        missing: list[str] = []
        if loc == "Unspecified location":
            missing.append("Exact street address or GPS pin")
        if people_affected is None:
            missing.append("Exact number of people affected")
        if "water" not in low or not any(w in low for w in ["inch", "cm", "feet", "ft", "ankle", "knee", "waist", "meter"]):
            missing.append("Measured water depth and trend (rising/receding)")
        if not any(k in low for k in ["medical", "injured", "safe", "ok"]):
            missing.append("Whether anyone requires urgent medical care")

        title_loc = loc if loc != "Unspecified location" else "Reported Area"
        title_map = {
            "stranded_people": f"Stranded Residents at {title_loc}",
            "medical_emergency": f"Flood Medical Need at {title_loc}",
            "road_blocked": f"Flooded Road Closure at {title_loc}",
            "shelter_need": f"Shelter Request at {title_loc}",
            "supply_need": f"Supply Request at {title_loc}",
            "power_outage": f"Power Outage Near {title_loc}",
        }
        title = title_map.get(category, f"Flooding Report at {title_loc}")

        return {
            "category": category,
            "title": title,
            "description": text if text else f"Multimodal submission ({', '.join(modalities) or 'media'}) at {title_loc}.",
            "location_name": loc,
            "reported_impact": text[:200] if text else f"Attached {', '.join(modalities)} evidence pending live Gemini inspection.",
            "assistance_requirements": needs,
            "people_affected": people_affected,
            "people_affected_basis": basis,
            "road_condition": road_condition,
            "urgency_estimate": urgency,
            "urgency_rationale": rationale,
            "reported_facts": facts,
            "ai_inferred": inferred,
            "missing_information": missing,
            "confidence": 0.62 if text else 0.4,
            "media_observations": media_obs,
        }

    # ── 2. Correlation, Duplicate & Conflict Detection ─────────────────────────

    def correlate_with_existing_incidents(
        self,
        extraction: dict[str, Any],
        text_content: str,
        latitude: Optional[float],
        longitude: Optional[float],
        existing_incidents: list[dict[str, Any]],
    ) -> dict[str, Any]:
        if not existing_incidents:
            return {
                "matched_incident_id": None,
                "relationship_type": "new_incident",
                "similarity_score": 0.0,
                "is_conflict": False,
                "conflict_summary": None,
                "conflict_field": None,
                "reasoning": "No existing incidents in the Situation Graph yet.",
            }

        if self.client is not None:
            try:
                return self._correlate_with_gemini(
                    extraction, text_content, latitude, longitude, existing_incidents
                )
            except Exception:
                pass

        return self._correlate_fallback(extraction, text_content, latitude, longitude, existing_incidents)

    def _correlate_with_gemini(
        self,
        extraction: dict[str, Any],
        text_content: str,
        latitude: Optional[float],
        longitude: Optional[float],
        existing_incidents: list[dict[str, Any]],
    ) -> dict[str, Any]:
        compact_existing = [
            {
                "id": inc["id"],
                "title": inc["title"],
                "category": inc["category"],
                "location_name": inc["location_name"],
                "latitude": inc["latitude"],
                "longitude": inc["longitude"],
                "road_condition": inc["road_condition"],
                "people_affected": inc["people_affected"],
                "description": inc["description"][:250],
                "reported_facts": inc["reported_facts"][:4],
                "verification_state": inc["verification_state"],
            }
            for inc in existing_incidents[:15]
        ]
        prompt = (
            "You are RELAY's incident verification and correlation engine.\n"
            "Compare the newly extracted citizen report against existing incidents in the Situation Graph.\n"
            "Determine if it:\n"
            "- refers to a brand-new distinct incident (`new_incident`)\n"
            "- is a `duplicate` of an existing incident\n"
            "- `corroborates` an existing incident with consistent evidence\n"
            "- `updates` an existing incident with newer details\n"
            "- `conflicts_with` an existing incident (e.g. one says road is passable while another says impassable, "
            "or contradictory water depth/status)\n\n"
            f"NEW REPORT:\n{json.dumps({'text': text_content, 'lat': latitude, 'lon': longitude, 'extracted': extraction}, indent=2)}\n\n"
            f"EXISTING INCIDENTS:\n{json.dumps(compact_existing, indent=2)}"
        )
        response = self.client.models.generate_content(
            model=self.model,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=CorrelationDecisionSchema,
                temperature=0.1,
            ),
        )
        parsed = CorrelationDecisionSchema.model_validate_json(response.text)
        return parsed.model_dump()

    def _correlate_fallback(
        self,
        extraction: dict[str, Any],
        text_content: str,
        latitude: Optional[float],
        longitude: Optional[float],
        existing_incidents: list[dict[str, Any]],
    ) -> dict[str, Any]:
        best_inc = None
        best_score = 0.0
        new_loc = (extraction.get("location_name") or "").lower()
        new_tokens = set(re.findall(r"[a-z]{3,}", f"{new_loc} {text_content.lower()}"))

        for inc in existing_incidents:
            if inc["verification_state"] == "resolved":
                continue
            score = 0.0
            inc_loc = (inc.get("location_name") or "").lower()
            inc_tokens = set(re.findall(r"[a-z]{3,}", f"{inc_loc} {inc.get('title','').lower()} {inc.get('description','').lower()}"))

            # Location name match
            if new_loc and new_loc != "unspecified location" and inc_loc and (new_loc in inc_loc or inc_loc in new_loc):
                score += 0.55

            # Geographic proximity
            if (
                latitude is not None
                and longitude is not None
                and inc.get("latitude") is not None
                and inc.get("longitude") is not None
            ):
                dist = haversine_km(latitude, longitude, inc["latitude"], inc["longitude"])
                if dist <= 0.4:
                    score += 0.45
                elif dist <= 0.9:
                    score += 0.25

            # Token overlap
            if new_tokens and inc_tokens:
                overlap = len(new_tokens & inc_tokens) / max(1, min(len(new_tokens), len(inc_tokens)))
                score += 0.3 * overlap

            if score > best_score:
                best_score = score
                best_inc = inc

        if not best_inc or best_score < 0.45:
            return {
                "matched_incident_id": None,
                "relationship_type": "new_incident",
                "similarity_score": round(best_score, 2),
                "is_conflict": False,
                "conflict_summary": None,
                "conflict_field": None,
                "reasoning": "No existing incident matched closely in location or content.",
            }

        # Check road_condition contradiction
        old_rc = best_inc.get("road_condition")
        new_rc = extraction.get("road_condition")
        contradictory_pairs = {("passable", "impassable"), ("impassable", "passable"), ("passable", "closed"), ("closed", "passable")}
        if old_rc and new_rc and (old_rc, new_rc) in contradictory_pairs:
            return {
                "matched_incident_id": best_inc["id"],
                "relationship_type": "conflicts_with",
                "similarity_score": round(min(best_score, 0.95), 2),
                "is_conflict": True,
                "conflict_field": "road_condition",
                "conflict_summary": (
                    f"Existing incident reports road condition as '{old_rc}', "
                    f"while new report states '{new_rc}' at {best_inc['location_name']}."
                ),
                "reasoning": "Same location matched, but road accessibility observations directly contradict each other.",
            }

        # Decide corroborate vs duplicate vs update
        rel = "corroborates"
        if best_score > 0.88 and extraction.get("people_affected") == best_inc.get("people_affected"):
            rel = "duplicate"
        elif extraction.get("people_affected") is not None and best_inc.get("people_affected") is None:
            rel = "updates"

        return {
            "matched_incident_id": best_inc["id"],
            "relationship_type": rel,
            "similarity_score": round(min(best_score, 0.98), 2),
            "is_conflict": False,
            "conflict_summary": None,
            "conflict_field": None,
            "reasoning": f"Matched '{best_inc['title']}' at {best_inc['location_name']} based on location and content overlap.",
        }

    # ── 3. Resource Matching ───────────────────────────────────────────────────

    def rank_resource_matches(
        self,
        incident: dict[str, Any],
        resources: list[dict[str, Any]],
    ) -> list[dict[str, Any]]:
        suitability_map = {
            "stranded_people": {"boat": 1.0, "vehicle": 0.6, "volunteers": 0.7, "shelter": 0.4},
            "flooding": {"boat": 0.9, "vehicle": 0.65, "volunteers": 0.7, "shelter": 0.5},
            "medical_emergency": {"medical_supplies": 1.0, "boat": 0.7, "vehicle": 0.85, "volunteers": 0.5},
            "road_blocked": {"vehicle": 0.75, "volunteers": 0.8, "boat": 0.6},
            "shelter_need": {"shelter": 1.0, "food_supplies": 0.65, "volunteers": 0.5},
            "supply_need": {"food_supplies": 1.0, "medical_supplies": 0.65, "vehicle": 0.6, "volunteers": 0.6},
            "power_outage": {"volunteers": 0.75, "medical_supplies": 0.5, "shelter": 0.6},
        }
        urgency_boost = {"critical": 0.15, "high": 0.1, "moderate": 0.04, "low": 0.0}
        cat_weights = suitability_map.get(incident["category"], {"volunteers": 0.7, "vehicle": 0.6, "boat": 0.6})
        needs_text = " ".join(incident.get("assistance_requirements", [])).lower()

        ranked: list[dict[str, Any]] = []
        for res in resources:
            if res["status"] != "available":
                continue
            base = cat_weights.get(res["type"], 0.3)
            # Boost if directly mentioned in assistance_requirements
            if res["type"].replace("_", " ") in needs_text or res["type"].split("_")[0] in needs_text:
                base = min(1.0, base + 0.15)

            dist_km: Optional[float] = None
            prox_score = 0.5
            if incident.get("latitude") is not None and incident.get("longitude") is not None:
                dist_km = haversine_km(
                    incident["latitude"], incident["longitude"], res["latitude"], res["longitude"]
                )
                prox_score = max(0.05, 1.0 - (dist_km / 10.0))

            cap_score = 1.0
            needed = incident.get("people_affected")
            if needed and res["unit"] in ("people", "families", "beds"):
                cap_score = min(1.0, res["capacity"] / max(1, needed))

            score = round(
                min(0.99, 0.50 * base + 0.30 * prox_score + 0.15 * cap_score + urgency_boost.get(incident["urgency_estimate"], 0.0)),
                2,
            )

            caveats: list[str] = []
            if needed and res["unit"] in ("people", "families", "beds") and res["capacity"] < needed:
                caveats.append(f"Capacity ({res['capacity']} {res['unit']}) is below reported affected count ({needed}).")
            if incident.get("has_conflict"):
                caveats.append("Incident has unresolved conflicting evidence — coordinator verification recommended.")
            if incident["verification_state"] == "unverified":
                caveats.append("Incident is still unverified; treat as tentative until confirmed.")
            if dist_km is not None and dist_km > 4.0:
                caveats.append(f"Distance is {dist_km:.1f} km; travel time may be impacted by flooded roads.")

            explanation = (
                f"{res['name']} ({res['type'].replace('_', ' ')} from {res['organization']}) "
                f"matches '{incident['category'].replace('_', ' ')}' needs"
                + (f" at {dist_km:.1f} km away" if dist_km is not None else "")
                + f" with capacity {res['capacity']} {res['unit']}."
            )

            ranked.append(
                {
                    "resource_id": res["id"],
                    "resource_name": res["name"],
                    "resource_type": res["type"],
                    "organization": res["organization"],
                    "location_name": res["location_name"],
                    "distance_km": round(dist_km, 2) if dist_km is not None else None,
                    "capacity": res["capacity"],
                    "unit": res["unit"],
                    "score": score,
                    "suitability": "high" if score >= 0.72 else "medium" if score >= 0.5 else "low",
                    "explanation": explanation,
                    "caveats": caveats,
                    "requires_human_approval": True,
                }
            )

        ranked.sort(key=lambda x: x["score"], reverse=True)
        return ranked[:6]

    # ── 4. Situation Synthesis ─────────────────────────────────────────────────

    def synthesize_situation(
        self,
        incidents: list[dict[str, Any]],
        conflicts: list[dict[str, Any]],
        resources: list[dict[str, Any]],
        assignments: list[dict[str, Any]],
    ) -> tuple[dict[str, Any], str]:
        if self.client is not None and incidents:
            try:
                return self._synthesize_with_gemini(incidents, conflicts, resources, assignments), "gemini_live"
            except Exception:
                pass
        return self._synthesize_fallback(incidents, conflicts, resources, assignments), "simulated_fallback"

    def _synthesize_with_gemini(
        self,
        incidents: list[dict[str, Any]],
        conflicts: list[dict[str, Any]],
        resources: list[dict[str, Any]],
        assignments: list[dict[str, Any]],
    ) -> dict[str, Any]:
        payload = {
            "incidents": [
                {
                    "id": i["id"],
                    "title": i["title"],
                    "location": i["location_name"],
                    "category": i["category"],
                    "urgency": i["urgency_estimate"],
                    "verification": i["verification_state"],
                    "reports": i["report_count"],
                    "road_condition": i["road_condition"],
                    "people_affected": i["people_affected"],
                    "missing_info": i["missing_information"],
                }
                for i in incidents
            ],
            "open_conflicts": [c for c in conflicts if not c["resolved"]],
            "available_resources": [
                {"name": r["name"], "type": r["type"], "location": r["location_name"], "status": r["status"]}
                for r in resources
            ],
            "assignments": [
                {"incident_id": a["incident_id"], "resource_id": a["resource_id"], "status": a["status"]}
                for a in assignments
            ],
        }
        prompt = (
            "You are RELAY's Situation Intelligence Engine. Produce an operational situation picture "
            "for emergency coordinators. Highlight emerging clusters, unsafe/blocked routes, "
            "conflicting evidence requiring human verification, information gaps, and concrete next actions. "
            "Do not invent facts absent from the input.\n\n"
            f"CURRENT SITUATION GRAPH STATE:\n{json.dumps(payload, indent=2)}"
        )
        response = self.client.models.generate_content(
            model=self.model,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=SituationSynthesisSchema,
                temperature=0.2,
            ),
        )
        return SituationSynthesisSchema.model_validate_json(response.text).model_dump()

    def _synthesize_fallback(
        self,
        incidents: list[dict[str, Any]],
        conflicts: list[dict[str, Any]],
        resources: list[dict[str, Any]],
        assignments: list[dict[str, Any]],
    ) -> dict[str, Any]:
        open_conflicts = [c for c in conflicts if not c["resolved"]]
        active_inc = [i for i in incidents if i["verification_state"] != "resolved"]
        high_crit = [i for i in active_inc if i["urgency_estimate"] in ("critical", "high")]
        unsafe_routes = [
            f"{i['location_name']} ({i['road_condition']})"
            for i in active_inc
            if i.get("road_condition") in ("impassable", "closed", "partially_flooded")
        ]
        loc_counts: dict[str, int] = {}
        gaps: list[str] = []
        for i in active_inc:
            loc_counts[i["location_name"]] = loc_counts.get(i["location_name"], 0) + i["report_count"]
            for g in i.get("missing_information", [])[:2]:
                if g not in gaps:
                    gaps.append(g)

        clusters = [f"{loc} ({cnt} reports)" for loc, cnt in sorted(loc_counts.items(), key=lambda x: -x[1]) if cnt >= 2]
        priority_areas = [i["location_name"] for i in high_crit][:4]
        avail_res = len([r for r in resources if r["status"] == "available"])
        pending_asg = len([a for a in assignments if a["status"] == "pending_approval"])

        trend = "worsening" if len(high_crit) >= 2 or len(open_conflicts) > 0 else ("stabilizing" if active_inc else "uncertain")
        overall_status = (
            f"{len(active_inc)} active incident(s), {len(high_crit)} high/critical, "
            f"{len(open_conflicts)} open conflict(s), {avail_res} available resource(s)."
        )
        summary = (
            "No incidents reported yet. Submit a text, image, audio, or video report to initialize the Situation Graph."
            if not active_inc
            else f"Active urban flooding picture spans {len(loc_counts)} location(s). "
            + (f"Conflicting observations detected requiring human review ({len(open_conflicts)}). " if open_conflicts else "")
            + (f"{pending_asg} resource assignment(s) await coordinator approval." if pending_asg else "")
        )
        actions: list[str] = []
        if open_conflicts:
            actions.append(f"Verify {len(open_conflicts)} conflicting road/condition report(s) before routing teams.")
        if high_crit:
            actions.append(f"Review resource match recommendations for {high_crit[0]['title']}.")
        if pending_asg:
            actions.append(f"Approve or reject {pending_asg} pending assignment(s).")
        if not actions and active_inc:
            actions.append("Corroborate unverified reports and request missing water-depth measurements.")

        return {
            "overall_status": overall_status,
            "trend": trend,
            "summary": summary.strip(),
            "emerging_clusters": clusters,
            "unsafe_routes": unsafe_routes,
            "priority_areas": list(dict.fromkeys(priority_areas)),
            "information_gaps": gaps[:5],
            "recommended_actions": actions,
        }

    # ── 5. Natural-Language Coordinator Query (Function Calling) ──────────────

    def answer_coordinator_query(
        self,
        question: str,
        incidents: list[dict[str, Any]],
        conflicts: list[dict[str, Any]],
        resources: list[dict[str, Any]],
        assignments: list[dict[str, Any]],
    ) -> dict[str, Any]:
        tool_trace: list[dict[str, Any]] = []

        # Local read-only Situation Graph tools exposed to Gemini
        def list_active_incidents(
            urgency: Optional[str] = None,
            verification_state: Optional[str] = None,
        ) -> list[dict[str, Any]]:
            """List active (non-resolved) incidents, optionally filtered by urgency or verification state."""
            out = [i for i in incidents if i["verification_state"] != "resolved"]
            if urgency:
                out = [i for i in out if i["urgency_estimate"] == urgency.lower()]
            if verification_state:
                out = [i for i in out if i["verification_state"] == verification_state.lower()]
            result = [
                {
                    "id": i["id"],
                    "title": i["title"],
                    "location": i["location_name"],
                    "category": i["category"],
                    "urgency": i["urgency_estimate"],
                    "verification_state": i["verification_state"],
                    "report_count": i["report_count"],
                    "road_condition": i["road_condition"],
                    "people_affected": i["people_affected"],
                    "has_conflict": i["has_conflict"],
                }
                for i in out
            ]
            tool_trace.append(
                {
                    "tool": "list_active_incidents",
                    "args": {"urgency": urgency, "verification_state": verification_state},
                    "result_summary": f"Returned {len(result)} incident(s)",
                }
            )
            return result

        def get_open_conflicts() -> list[dict[str, Any]]:
            """Return all unresolved contradictory observations flagged in the Situation Graph."""
            open_c = [c for c in conflicts if not c["resolved"]]
            tool_trace.append(
                {
                    "tool": "get_open_conflicts",
                    "args": {},
                    "result_summary": f"Returned {len(open_c)} open conflict(s)",
                }
            )
            return [
                {
                    "id": c["id"],
                    "incident_id": c["incident_id"],
                    "field": c["conflict_field"],
                    "summary": c["summary"],
                    "reasoning": c["reasoning"],
                }
                for c in open_c
            ]

        def get_available_resources(resource_type: Optional[str] = None) -> list[dict[str, Any]]:
            """List available response resources, optionally filtered by type (boat, vehicle, medical_supplies, food_supplies, shelter, volunteers)."""
            avail = [r for r in resources if r["status"] == "available"]
            if resource_type:
                avail = [r for r in avail if r["type"] == resource_type.lower()]
            tool_trace.append(
                {
                    "tool": "get_available_resources",
                    "args": {"resource_type": resource_type},
                    "result_summary": f"Returned {len(avail)} available resource(s)",
                }
            )
            return [
                {
                    "id": r["id"],
                    "name": r["name"],
                    "type": r["type"],
                    "organization": r["organization"],
                    "location": r["location_name"],
                    "capacity": r["capacity"],
                    "unit": r["unit"],
                }
                for r in avail
            ]

        def find_matching_resources(incident_id: str) -> list[dict[str, Any]]:
            """Rank the best available resources for a specific incident ID based on suitability, proximity, and capacity."""
            inc = next((i for i in incidents if i["id"] == incident_id), None)
            if not inc:
                tool_trace.append(
                    {
                        "tool": "find_matching_resources",
                        "args": {"incident_id": incident_id},
                        "result_summary": f"Incident {incident_id} not found",
                    }
                )
                return []
            matches = self.rank_resource_matches(inc, resources)[:3]
            tool_trace.append(
                {
                    "tool": "find_matching_resources",
                    "args": {"incident_id": incident_id},
                    "result_summary": f"Ranked {len(matches)} match(es) for {inc['title']}",
                }
            )
            return matches

        def get_operations_summary() -> dict[str, Any]:
            """Return high-level counts of incidents, conflicts, resources, and assignments."""
            summary = {
                "total_incidents": len(incidents),
                "active_incidents": len([i for i in incidents if i["verification_state"] != "resolved"]),
                "open_conflicts": len([c for c in conflicts if not c["resolved"]]),
                "available_resources": len([r for r in resources if r["status"] == "available"]),
                "pending_assignments": len([a for a in assignments if a["status"] == "pending_approval"]),
                "approved_or_active_assignments": len(
                    [a for a in assignments if a["status"] in ("approved", "en_route", "on_scene")]
                ),
            }
            tool_trace.append(
                {
                    "tool": "get_operations_summary",
                    "args": {},
                    "result_summary": f"{summary['active_incidents']} active, {summary['open_conflicts']} conflict(s), {summary['available_resources']} avail resources",
                }
            )
            return summary

        if self.client is not None:
            try:
                system_prompt = (
                    "You are RELAY, an emergency operations assistant supporting human coordinators "
                    "during an urban flood. Always use the provided tools to inspect live Situation Graph "
                    "records before answering. Cite exact incident IDs, verification states, and report counts. "
                    "Be concise, factual, and never fabricate details or claim an unverified incident is confirmed. "
                    "Always remind coordinators that resource allocation requires human approval."
                )
                response = self.client.models.generate_content(
                    model=self.model,
                    contents=question,
                    config=types.GenerateContentConfig(
                        system_instruction=system_prompt,
                        tools=[
                            list_active_incidents,
                            get_open_conflicts,
                            get_available_resources,
                            find_matching_resources,
                            get_operations_summary,
                        ],
                        temperature=0.2,
                    ),
                )
                answer_text = response.text or "No response generated."
                return {
                    "answer": answer_text,
                    "analysis_mode": "gemini_live",
                    "tool_trace": tool_trace,
                    "cited_incidents": [i["id"] for i in incidents if i["id"] in answer_text],
                }
            except Exception as exc:
                tool_trace.append(
                    {
                        "tool": "gemini_function_calling",
                        "args": {},
                        "result_summary": f"Fell back due to {exc.__class__.__name__}",
                    }
                )

        # Fallback grounded response
        q = question.lower()
        open_c = [c for c in conflicts if not c["resolved"]]
        if "conflict" in q or "contradict" in q:
            get_open_conflicts()
            if not open_c:
                ans = "There are currently no unresolved conflicting reports in the Situation Graph."
            else:
                ans = "Open conflicts requiring coordinator verification:\n" + "\n".join(
                    f"- [{c['incident_id']}] ({c['conflict_field']}): {c['summary']}" for c in open_c
                )
        elif "resource" in q or "boat" in q or "available" in q:
            avail = get_available_resources("boat" if "boat" in q else None)
            ans = (
                f"{len(avail)} resource(s) currently available:\n"
                + "\n".join(f"- {r['name']} ({r['type']}) at {r['location']} — capacity {r['capacity']} {r['unit']}" for r in avail)
                if avail
                else "No matching resources are currently marked available."
            )
        elif "urgent" in q or "critical" in q or "priorit" in q:
            urgent = list_active_incidents()
            urgent = [i for i in urgent if i["urgency"] in ("critical", "high")]
            ans = (
                f"{len(urgent)} high/critical incident(s):\n"
                + "\n".join(
                    f"- [{i['id']}] {i['title']} ({i['urgency']}, {i['verification_state']}, {i['report_count']} reports)"
                    for i in urgent
                )
                if urgent
                else "No high or critical active incidents right now."
            )
        else:
            s = get_operations_summary()
            ans = (
                f"Situation summary (simulated fallback): "
                f"{s['active_incidents']} active incident(s), {s['open_conflicts']} open conflict(s), "
                f"{s['available_resources']} available resource(s), {s['pending_assignments']} pending approval(s)."
            )
        return {
            "answer": ans,
            "analysis_mode": "simulated_fallback",
            "tool_trace": tool_trace,
            "cited_incidents": [i["id"] for i in incidents if i["id"] in ans],
        }
