import type { RelayState, ResourceMatch, VerificationState } from "./types";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export const WS_URL =
  process.env.NEXT_PUBLIC_WS_URL ||
  API_BASE.replace(/^http/, "ws") + "/ws/situation";

const TOKEN_KEY = "relay_auth_token";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    window.localStorage.setItem(TOKEN_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_KEY);
  }
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: "citizen" | "volunteer" | "coordinator" | "admin";
  is_active: boolean;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface AdminOverview {
  database_engine: string;
  database_path: string;
  table_counts: Record<string, number>;
  user_role_counts: Record<string, number>;
  active_ws_connections: number;
  ai_engine: {
    mode: string;
    model: string;
    auth_source?: string;
    project?: string | null;
    location?: string | null;
  };
  requested_by: string;
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init?.headers || undefined);
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text();
    let msg = text;
    try {
      const parsed = JSON.parse(text);
      if (parsed?.detail) msg = String(parsed.detail);
    } catch {
      // leave raw text
    }
    throw new Error(`${res.status}: ${msg}`);
  }
  return res.json();
}

export function loginUser(email: string, password: string): Promise<{
  access_token: string;
  token_type: string;
  user: AuthUser;
}> {
  return req("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
}

export function registerUser(
  name: string,
  email: string,
  password: string
): Promise<{
  access_token: string;
  token_type: string;
  user: AuthUser;
}> {
  return req("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, email, password }),
  });
}

export function fetchMe(): Promise<{ user: AuthUser }> {
  return req("/api/auth/me");
}

export function fetchAdminOverview(): Promise<AdminOverview> {
  return req("/api/admin/overview");
}

export function fetchAdminUsers(): Promise<AuthUser[]> {
  return req("/api/admin/users");
}

export function updateUserRole(userId: string, role: AuthUser["role"]): Promise<{ user: AuthUser }> {
  return req(`/api/admin/users/${userId}/role`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role }),
  });
}

export function updateUserStatus(userId: string, is_active: boolean): Promise<{ user: AuthUser }> {
  return req(`/api/admin/users/${userId}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ is_active }),
  });
}

export function fetchState(): Promise<RelayState> {
  return req<RelayState>("/api/state");
}

export function submitReport(formData: FormData) {
  return req<Record<string, unknown>>("/api/reports", {
    method: "POST",
    body: formData,
  });
}

export function verifyIncident(
  incidentId: string,
  verification_state: VerificationState,
  note: string,
  coordinator_name = "Lead Coordinator"
) {
  return req(`/api/incidents/${incidentId}/verify`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ verification_state, note, coordinator_name }),
  });
}

export function fetchMatches(incidentId: string): Promise<{
  incident_id: string;
  matches: ResourceMatch[];
  analysis_mode: string;
}> {
  return req(`/api/incidents/${incidentId}/matches`);
}

export function proposeAssignment(payload: {
  incident_id: string;
  resource_id: string;
  reason: string;
  ai_score?: number;
  ai_explanation?: string;
  coordinator_name?: string;
}) {
  return req("/api/assignments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function decideAssignment(
  assignmentId: string,
  action: "approve" | "reject" | "en_route" | "on_scene" | "complete",
  note = "",
  coordinator_name = "Lead Coordinator"
) {
  return req(`/api/assignments/${assignmentId}/decision`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, note, coordinator_name }),
  });
}

export function createResource(payload: {
  name: string;
  type: string;
  organization: string;
  location_name: string;
  latitude: number;
  longitude: number;
  capacity: number;
  unit: string;
  notes?: string;
}) {
  return req("/api/resources", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...payload, is_simulated: true }),
  });
}

export interface ToolTraceEntry {
  tool: string;
  args: Record<string, unknown>;
  result_summary: string;
}

export function askCoordinatorAI(question: string): Promise<{
  answer: string;
  analysis_mode: string;
  tool_trace: ToolTraceEntry[];
  cited_incidents: string[];
}> {
  return req("/api/query", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
  });
}

export function resolveConflict(
  conflictId: string,
  payload: {
    chosen_report_id?: string | null;
    resolved_value?: string | null;
    mark_incident_verified?: boolean;
    note?: string;
    coordinator_name?: string;
  }
) {
  return req(`/api/conflicts/${conflictId}/resolve`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mark_incident_verified: true,
      coordinator_name: "Lead Coordinator",
      ...payload,
    }),
  });
}

export function loadDemoScenario() {
  return req("/api/demo/load", { method: "POST" });
}

export interface DemoStepMeta {
  step: number;
  label: string;
  summary: string;
}

export function fetchDemoSteps(): Promise<DemoStepMeta[]> {
  return req<DemoStepMeta[]>("/api/demo/steps");
}

export function runDemoStep(stepIndex: number): Promise<{
  step: number;
  meta: DemoStepMeta;
  result: {
    incident: { id: string; title: string; verification_state: string };
    correlation: { relationship_type: string; is_conflict: boolean };
  };
}> {
  return req(`/api/demo/step/${stepIndex}`, { method: "POST" });
}

export function resetDemo() {
  return req("/api/demo/reset", { method: "POST" });
}
