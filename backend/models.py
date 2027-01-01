from __future__ import annotations

from enum import Enum
from typing import Any, Literal, Optional
from pydantic import BaseModel, Field


class VerificationState(str, Enum):
    UNVERIFIED = "unverified"
    CORROBORATED = "corroborated"
    CONFLICTING = "conflicting"
    VERIFIED_BY_COORDINATOR = "verified_by_coordinator"
    RESOLVED = "resolved"


class IncidentCategory(str, Enum):
    FLOODING = "flooding"
    STRANDED_PEOPLE = "stranded_people"
    ROAD_BLOCKED = "road_blocked"
    MEDICAL_EMERGENCY = "medical_emergency"
    INFRASTRUCTURE_DAMAGE = "infrastructure_damage"
    POWER_OUTAGE = "power_outage"
    SHELTER_NEED = "shelter_need"
    SUPPLY_NEED = "supply_need"
    OTHER = "other"


class UrgencyLevel(str, Enum):
    LOW = "low"
    MODERATE = "moderate"
    HIGH = "high"
    CRITICAL = "critical"


class ResourceType(str, Enum):
    BOAT = "boat"
    VEHICLE = "vehicle"
    MEDICAL_SUPPLIES = "medical_supplies"
    FOOD_SUPPLIES = "food_supplies"
    SHELTER = "shelter"
    VOLUNTEERS = "volunteers"
    OTHER = "other"


class AssignmentStatus(str, Enum):
    PENDING_APPROVAL = "pending_approval"
    APPROVED = "approved"
    REJECTED = "rejected"
    EN_ROUTE = "en_route"
    ON_SCENE = "on_scene"
    COMPLETED = "completed"


class MediaType(str, Enum):
    IMAGE = "image"
    VIDEO = "video"
    AUDIO = "audio"
    TEXT = "text"


class EvidenceItem(BaseModel):
    source_report_id: str
    modality: MediaType
    excerpt: str
    timestamp: str


class ExtractedReportSchema(BaseModel):
    """Structured output schema enforced on Gemini multimodal extraction."""
    category: str = Field(
        description="One of: flooding, stranded_people, road_blocked, medical_emergency, infrastructure_damage, power_outage, shelter_need, supply_need, other"
    )
    title: str = Field(description="Concise 4-9 word operational title for the incident.")
    description: str = Field(description="Factual summary grounded only in the submitted report/media.")
    location_name: str = Field(description="Neighborhood, street, landmark, or area mentioned. Use 'Unspecified location' if absent.")
    reported_impact: str = Field(description="Observed impact directly described or visible.")
    assistance_requirements: list[str] = Field(
        default_factory=list,
        description="Explicit assistance needs, e.g. boat evacuation, drinking water, medical kit."
    )
    people_affected: Optional[int] = Field(
        default=None,
        description="Exact number ONLY if explicitly reported or clearly countable; otherwise null. Never guess."
    )
    people_affected_basis: str = Field(
        default="not_reported",
        description="How people_affected was determined (e.g. 'explicitly_stated', 'visible_in_image', 'not_reported')."
    )
    road_condition: Optional[str] = Field(
        default=None,
        description="If a road condition is reported: 'passable', 'partially_flooded', 'impassable', 'closed', or null."
    )
    urgency_estimate: str = Field(
        description="AI-inferred urgency: low, moderate, high, or critical."
    )
    urgency_rationale: str = Field(
        description="Short reason explaining the AI-inferred urgency."
    )
    reported_facts: list[str] = Field(
        default_factory=list,
        description="Statements strictly observed in the text/image/audio/video."
    )
    ai_inferred: list[str] = Field(
        default_factory=list,
        description="Inferences, interpretations, or risk assessments added by AI."
    )
    missing_information: list[str] = Field(
        default_factory=list,
        description="Critical details missing for responders (exact house number, water depth, medical conditions, etc.)."
    )
    confidence: float = Field(
        ge=0.0,
        le=1.0,
        description="Extraction confidence from 0.0 to 1.0 based on clarity of evidence."
    )
    media_observations: list[str] = Field(
        default_factory=list,
        description="Specific visual or audio observations from attached media files."
    )


class CorrelationDecisionSchema(BaseModel):
    """Structured output schema for duplicate / related / conflict analysis."""
    matched_incident_id: Optional[str] = Field(
        default=None,
        description="ID of existing incident this report refers to, or null if it represents a new distinct incident."
    )
    relationship_type: str = Field(
        description="One of: new_incident, duplicate, corroborates, updates, conflicts_with"
    )
    similarity_score: float = Field(ge=0.0, le=1.0)
    is_conflict: bool = Field(
        description="True if this report directly contradicts an existing observation (e.g. road passable vs impassable, water receding vs rising sharply)."
    )
    conflict_summary: Optional[str] = Field(
        default=None,
        description="Clear explanation of the contradiction if is_conflict is true."
    )
    conflict_field: Optional[str] = Field(
        default=None,
        description="Field in conflict, e.g. 'road_condition', 'water_level', 'people_affected', 'accessibility'."
    )
    reasoning: str = Field(
        description="Concise rationale referencing specific facts from both reports."
    )


class ResourceMatchExplanationSchema(BaseModel):
    score: float = Field(ge=0.0, le=1.0)
    suitability: str
    explanation: str
    caveats: list[str] = Field(default_factory=list)


class SituationSynthesisSchema(BaseModel):
    overall_status: str
    trend: str = Field(description="worsening, stabilizing, improving, or uncertain")
    summary: str
    emerging_clusters: list[str] = Field(default_factory=list)
    unsafe_routes: list[str] = Field(default_factory=list)
    priority_areas: list[str] = Field(default_factory=list)
    information_gaps: list[str] = Field(default_factory=list)
    recommended_actions: list[str] = Field(default_factory=list)


class ResourceCreate(BaseModel):
    name: str
    type: ResourceType
    organization: str
    location_name: str
    latitude: float
    longitude: float
    capacity: int = Field(ge=1, default=1)
    unit: str = "people"
    status: str = "available"
    notes: str = ""
    is_simulated: bool = True


class IncidentStatusUpdate(BaseModel):
    verification_state: VerificationState
    coordinator_name: str = "Lead Coordinator"
    note: str = ""


class AssignmentCreate(BaseModel):
    incident_id: str
    resource_id: str
    reason: str
    recommended_by_ai: bool = True
    ai_score: Optional[float] = None
    ai_explanation: Optional[str] = None
    coordinator_name: str = "Lead Coordinator"


class AssignmentDecision(BaseModel):
    action: Literal["approve", "reject", "en_route", "on_scene", "complete"]
    coordinator_name: str = "Lead Coordinator"
    note: str = ""


class CoordinatorQueryRequest(BaseModel):
    question: str


class UserRole(str, Enum):
    CITIZEN = "citizen"
    VOLUNTEER = "volunteer"
    COORDINATOR = "coordinator"
    ADMIN = "admin"


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: str = Field(min_length=5, max_length=120)
    password: str = Field(min_length=6, max_length=128)


class LoginRequest(BaseModel):
    email: str
    password: str


class UserRoleUpdate(BaseModel):
    role: UserRole


class UserStatusUpdate(BaseModel):
    is_active: bool


class ConflictResolveRequest(BaseModel):
    chosen_report_id: Optional[str] = None
    resolved_value: Optional[str] = None
    mark_incident_verified: bool = True
    coordinator_name: str = "Lead Coordinator"
    note: str = ""
