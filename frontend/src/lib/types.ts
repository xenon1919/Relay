export type VerificationState =
  | "unverified"
  | "corroborated"
  | "conflicting"
  | "verified_by_coordinator"
  | "resolved";

export type UrgencyLevel = "low" | "moderate" | "high" | "critical";

export interface AIEngineInfo {
  mode: "gemini_live" | "simulated_fallback";
  model: string;
  sdk_installed: boolean;
  api_key_configured: boolean;
}

export interface EvidenceItem {
  source_report_id: string;
  modality: "image" | "video" | "audio" | "text";
  excerpt: string;
  timestamp: string;
}

export interface Incident {
  id: string;
  title: string;
  category: string;
  description: string;
  location_name: string;
  latitude: number | null;
  longitude: number | null;
  reported_impact: string;
  assistance_requirements: string[];
  people_affected: number | null;
  people_affected_basis: string;
  road_condition: string | null;
  urgency_estimate: UrgencyLevel;
  urgency_rationale: string;
  verification_state: VerificationState;
  reported_facts: string[];
  ai_inferred: string[];
  missing_information: string[];
  evidence: EvidenceItem[];
  report_count: number;
  has_conflict: boolean;
  is_simulated: boolean;
  created_at: string;
  updated_at: string;
}

export interface MediaAttachment {
  filename: string;
  saved_name: string;
  media_type: "image" | "video" | "audio" | "text";
  mime_type: string;
  url: string;
}

export interface CitizenReport {
  id: string;
  text_content: string;
  reporter_label: string;
  location_name: string | null;
  latitude: number | null;
  longitude: number | null;
  category_hint: string | null;
  media: MediaAttachment[];
  extraction: Record<string, unknown>;
  analysis_mode: string;
  is_simulated: boolean;
  linked_incident_id: string | null;
  relationship_type: string | null;
  created_at: string;
}

export interface ConflictRecord {
  id: string;
  incident_id: string;
  report_a_id: string | null;
  report_b_id: string;
  conflict_field: string;
  summary: string;
  reasoning: string;
  resolved: boolean;
  resolution_note: string | null;
  created_at: string;
}

export interface Resource {
  id: string;
  name: string;
  type: string;
  organization: string;
  location_name: string;
  latitude: number;
  longitude: number;
  capacity: number;
  unit: string;
  status: string;
  notes: string;
  is_simulated: boolean;
  created_at: string;
  updated_at: string;
}

export interface ResourceMatch {
  resource_id: string;
  resource_name: string;
  resource_type: string;
  organization: string;
  location_name: string;
  distance_km: number | null;
  capacity: number;
  unit: string;
  score: number;
  suitability: "high" | "medium" | "low";
  explanation: string;
  caveats: string[];
  requires_human_approval: boolean;
}

export interface Assignment {
  id: string;
  incident_id: string;
  resource_id: string;
  status: "pending_approval" | "approved" | "rejected" | "en_route" | "on_scene" | "completed";
  reason: string;
  recommended_by_ai: boolean;
  ai_score: number | null;
  ai_explanation: string | null;
  coordinator_name: string | null;
  decision_note: string | null;
  is_simulated: boolean;
  created_at: string;
  updated_at: string;
}

export interface GraphNode {
  id: string;
  node_type: string;
  label: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  relation: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface SituationSnapshot {
  id: string;
  analysis_mode: string;
  created_at: string;
  synthesis: {
    overall_status: string;
    trend: string;
    summary: string;
    emerging_clusters: string[];
    unsafe_routes: string[];
    priority_areas: string[];
    information_gaps: string[];
    recommended_actions: string[];
  };
}

export interface AuditEntry {
  id: string;
  actor: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface RelayState {
  ai_engine: AIEngineInfo;
  incidents: Incident[];
  reports: CitizenReport[];
  conflicts: ConflictRecord[];
  resources: Resource[];
  assignments: Assignment[];
  graph: { nodes: GraphNode[]; edges: GraphEdge[] };
  situation: SituationSnapshot;
  audit_log: AuditEntry[];
}
