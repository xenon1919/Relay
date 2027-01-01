"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Database,
  FileText,
  History,
  Image as ImageIcon,
  LayoutDashboard,
  Mic,
  Network,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Truck,
  Video,
} from "lucide-react";
import {
  askCoordinatorAI,
  createResource,
  decideAssignment,
  fetchState,
  loadDemoScenario,
  resetDemo,
  type ToolTraceEntry,
  WS_URL,
} from "@/lib/api";
import type { RelayState } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import ConflictResolutionView from "@/components/ConflictResolutionView";
import DemoPlayer from "@/components/DemoPlayer";
import IncidentInspector from "@/components/IncidentInspector";
import ReportModal from "@/components/ReportModal";
import SituationGraphView from "@/components/SituationGraphView";
import { useAuth } from "@/components/AuthProvider";

const SituationMap = dynamic(() => import("@/components/SituationMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[400px] rounded-lg bg-card border flex items-center justify-center text-xs text-muted-foreground">
      Loading map...
    </div>
  ),
});

type TabId =
  | "overview"
  | "incidents"
  | "conflicts"
  | "resources"
  | "assignments"
  | "reports"
  | "graph"
  | "query"
  | "audit";

export default function RelayDashboard() {
  const { user, logout } = useAuth();
  const [state, setState] = useState<RelayState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>("overview");
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [pickedCoords, setPickedCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [wsLive, setWsLive] = useState(false);

  const [question, setQuestion] = useState("");
  const [qaHistory, setQaHistory] = useState<
    { q: string; a: string; mode: string; tool_trace: ToolTraceEntry[]; cited_incidents: string[] }[]
  >([]);

  const [newResName, setNewResName] = useState("");
  const [newResType, setNewResType] = useState("boat");
  const [newResCap, setNewResCap] = useState("6");

  const refresh = useCallback(async () => {
    try {
      const data = await fetchState();
      setState(data);
      setError(null);
      setSelectedIncidentId((prev) => {
        if (prev && data.incidents.some((i) => i.id === prev)) return prev;
        return data.incidents[0]?.id ?? null;
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? `Cannot reach backend (${err.message}). Ensure FastAPI is running on port 8000.`
          : "Backend unreachable"
      );
    }
  }, []);

  useEffect(() => {
    refresh();
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(WS_URL);
      ws.onopen = () => setWsLive(true);
      ws.onclose = () => setWsLive(false);
      ws.onmessage = () => {
        refresh();
      };
    } catch {
      setWsLive(false);
    }
    return () => ws?.close();
  }, [refresh]);

  const handleLoadDemo = async () => {
    setBusy(true);
    try {
      await loadDemoScenario();
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setBusy(true);
    try {
      await resetDemo();
      setSelectedIncidentId(null);
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const runAsk = async (promptText: string) => {
    if (!promptText.trim()) return;
    setBusy(true);
    try {
      const res = await askCoordinatorAI(promptText);
      setQaHistory((prev) => [
        {
          q: promptText,
          a: res.answer,
          mode: res.analysis_mode,
          tool_trace: res.tool_trace || [],
          cited_incidents: res.cited_incidents || [],
        },
        ...prev,
      ]);
      setQuestion("");
    } finally {
      setBusy(false);
    }
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAsk(question);
  };

  const handleAddResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newResName.trim()) return;
    setBusy(true);
    try {
      await createResource({
        name: newResName,
        type: newResType,
        organization: "Local Volunteer Group (SIMULATED)",
        location_name: "Central Staging",
        latitude: 12.973 + (Math.random() - 0.5) * 0.015,
        longitude: 77.595 + (Math.random() - 0.5) * 0.015,
        capacity: Number(newResCap) || 1,
        unit: newResType === "food_supplies" ? "meals" : newResType === "shelter" ? "beds" : "people",
      });
      setNewResName("");
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const selectedIncident =
    state?.incidents.find((i) => i.id === selectedIncidentId) ?? state?.incidents[0] ?? null;
  const openConflicts = state?.conflicts.filter((c) => !c.resolved) ?? [];
  const pendingAssignments =
    state?.assignments.filter((a) => a.status === "pending_approval") ?? [];

  const navItems: { id: TabId; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: "overview", label: "Overview", icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
    {
      id: "incidents",
      label: "Incidents",
      icon: <AlertTriangle className="w-3.5 h-3.5" />,
      count: state?.incidents.length,
    },
    {
      id: "conflicts",
      label: "Conflicts",
      icon: <ShieldAlert className="w-3.5 h-3.5" />,
      count: openConflicts.length || undefined,
    },
    {
      id: "resources",
      label: "Resources",
      icon: <Truck className="w-3.5 h-3.5" />,
      count: state?.resources.length,
    },
    {
      id: "assignments",
      label: "Assignments",
      icon: <ClipboardCheck className="w-3.5 h-3.5" />,
      count: pendingAssignments.length || undefined,
    },
    {
      id: "reports",
      label: "Reports",
      icon: <FileText className="w-3.5 h-3.5" />,
      count: state?.reports.length,
    },
    { id: "graph", label: "Situation Graph", icon: <Network className="w-3.5 h-3.5" /> },
    { id: "query", label: "Ask AI", icon: <Bot className="w-3.5 h-3.5" /> },
    { id: "audit", label: "Audit Log", icon: <History className="w-3.5 h-3.5" /> },
  ];

  const modalityIcon = (m?: string) => {
    if (m === "image") return <ImageIcon className="w-3.5 h-3.5 text-muted-foreground" />;
    if (m === "audio") return <Mic className="w-3.5 h-3.5 text-muted-foreground" />;
    if (m === "video") return <Video className="w-3.5 h-3.5 text-muted-foreground" />;
    return <FileText className="w-3.5 h-3.5 text-muted-foreground" />;
  };

  const stateVariant = (s: string): "warning" | "info" | "destructive" | "success" | "secondary" => {
    if (s === "corroborated") return "info";
    if (s === "conflicting") return "destructive";
    if (s === "verified_by_coordinator") return "success";
    if (s === "resolved") return "secondary";
    return "warning";
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      {/* Top Bar */}
      <header className="h-12 border-b bg-card px-4 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <span className="font-semibold tracking-tight text-sm">RELAY</span>
          <Separator orientation="vertical" className="h-4" />
          <div className="hidden sm:flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className={`w-1.5 h-1.5 rounded-full ${wsLive ? "bg-emerald-500" : "bg-amber-500"}`} />
            {wsLive ? "Live" : "Offline"}
          </div>
          <Badge variant="warning" className="hidden md:inline-flex">
            Simulated Flood Demo
          </Badge>
          {state && (
            <Badge variant="secondary" className="hidden lg:inline-flex font-mono text-[10px]">
              {state.ai_engine.mode === "gemini_live" ? state.ai_engine.model : "fallback-mode"}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden md:flex items-center rounded-md border bg-background p-0.5 mr-1">
            <span className="px-2 py-1 text-[11px] font-medium rounded bg-secondary text-foreground">
              Coordinator
            </span>
            <Link
              href="/report"
              className="px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground rounded transition-colors"
            >
              Citizen
            </Link>
            <Link
              href="/volunteer"
              className="px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground rounded transition-colors"
            >
              Volunteer
            </Link>
            <Link
              href="/admin"
              className="px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground rounded transition-colors"
            >
              Admin
            </Link>
          </div>
          {user ? (
            <div className="hidden lg:flex items-center gap-1.5 mr-1">
              <Badge variant="outline" className="text-[10px] font-mono">
                {user.role}
              </Badge>
              <Button variant="ghost" size="sm" onClick={logout}>
                Sign out
              </Button>
            </div>
          ) : (
            <Link href="/login">
              <Button variant="outline" size="sm">
                Sign in
              </Button>
            </Link>
          )}
          <Button
            size="sm"
            onClick={() => {
              setPickedCoords(null);
              setReportOpen(true);
            }}
          >
            <Plus className="w-3.5 h-3.5" /> New report
          </Button>
          <Button variant="outline" size="sm" disabled={busy} onClick={handleLoadDemo}>
            {busy ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Database className="w-3.5 h-3.5" />
            )}
            {busy ? "Analyzing..." : "Load demo"}
          </Button>
          <Button variant="ghost" size="icon" disabled={busy} onClick={handleReset} title="Reset">
            <RotateCcw className="w-3.5 h-3.5" />
          </Button>
          <Button variant="ghost" size="icon" onClick={refresh} title="Refresh">
            <RefreshCw className="w-3.5 h-3.5" />
          </Button>
        </div>
      </header>

      {error && (
        <div className="border-b border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-400">
          {error}
        </div>
      )}

      {/* Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* Sidebar */}
        <aside className="w-full lg:w-52 border-b lg:border-b-0 lg:border-r bg-card/50 p-2.5 shrink-0 flex flex-col justify-between">
          <div>
            <div className="text-[11px] font-medium text-muted-foreground px-2.5 py-1.5">
              Operations
            </div>
            <nav className="flex lg:flex-col gap-0.5 overflow-x-auto">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-xs transition-colors whitespace-nowrap ${
                    tab === item.id
                      ? "bg-secondary text-foreground font-medium"
                      : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    {item.icon}
                    {item.label}
                  </span>
                  {item.count !== undefined && (
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {item.count}
                    </span>
                  )}
                </button>
              ))}
            </nav>
          </div>

          <div className="hidden lg:block p-2.5 mt-4 rounded-md border bg-background text-[11px] text-muted-foreground leading-relaxed">
            Decision-support only. Every incident verification and resource dispatch requires human approval.
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 p-4 overflow-y-auto space-y-4 min-w-0">
          {tab === "overview" && (
            <>
              <DemoPlayer
                onStepComplete={(incidentId) => {
                  setSelectedIncidentId(incidentId);
                  refresh();
                }}
                onResetComplete={() => {
                  setSelectedIncidentId(null);
                  refresh();
                }}
              />
              <div className="h-[420px]">
                <SituationMap
                  incidents={state?.incidents ?? []}
                  resources={state?.resources ?? []}
                  assignments={state?.assignments ?? []}
                  selectedIncidentId={selectedIncident?.id ?? null}
                  onSelectIncident={(id) => setSelectedIncidentId(id)}
                  onPickLocation={(lat, lon) => {
                    setPickedCoords({ lat, lon });
                    setReportOpen(true);
                  }}
                />
              </div>

              {selectedIncident ? (
                <IncidentInspector
                  incident={selectedIncident}
                  conflicts={state?.conflicts ?? []}
                  onUpdated={refresh}
                />
              ) : (
                <Card>
                  <CardContent className="py-10 text-center space-y-2">
                    <p className="text-sm font-medium">No active incidents</p>
                    <p className="text-xs text-muted-foreground">
                      Click Load demo to populate a simulated flood scenario, or create a new multimodal report.
                    </p>
                  </CardContent>
                </Card>
              )}
            </>
          )}

          {tab === "incidents" && (
            <div className="space-y-4">
              <Card>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>ID</TableHead>
                      <TableHead>Incident</TableHead>
                      <TableHead>Location</TableHead>
                      <TableHead>Urgency</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Reports</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(state?.incidents ?? []).map((inc) => (
                      <TableRow
                        key={inc.id}
                        onClick={() => setSelectedIncidentId(inc.id)}
                        className={`cursor-pointer ${
                          selectedIncident?.id === inc.id ? "bg-muted/60" : ""
                        }`}
                      >
                        <TableCell className="font-mono text-[11px] text-muted-foreground">
                          {inc.id}
                        </TableCell>
                        <TableCell className="font-medium">{inc.title}</TableCell>
                        <TableCell className="text-muted-foreground">{inc.location_name}</TableCell>
                        <TableCell className="capitalize">{inc.urgency_estimate}</TableCell>
                        <TableCell>
                          <Badge variant={stateVariant(inc.verification_state)}>
                            {inc.verification_state.replaceAll("_", " ")}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right font-mono">{inc.report_count}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
              {selectedIncident && (
                <IncidentInspector
                  incident={selectedIncident}
                  conflicts={state?.conflicts ?? []}
                  onUpdated={refresh}
                />
              )}
            </div>
          )}

          {tab === "conflicts" && (
            <ConflictResolutionView
              conflicts={state?.conflicts ?? []}
              reports={state?.reports ?? []}
              incidents={state?.incidents ?? []}
              onResolved={refresh}
              onSelectIncident={(incId) => {
                setSelectedIncidentId(incId);
                setTab("incidents");
              }}
            />
          )}

          {tab === "resources" && (
            <div className="space-y-4">
              <Card>
                <CardContent className="p-4">
                  <form
                    onSubmit={handleAddResource}
                    className="grid grid-cols-1 md:grid-cols-5 gap-2.5 items-end"
                  >
                    <div className="md:col-span-2 space-y-1">
                      <label className="text-[11px] text-muted-foreground">Resource name</label>
                      <Input
                        value={newResName}
                        onChange={(e) => setNewResName(e.target.value)}
                        placeholder="e.g. Rescue Boat 3"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-muted-foreground">Type</label>
                      <select
                        value={newResType}
                        onChange={(e) => setNewResType(e.target.value)}
                        className="flex h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                      >
                        <option value="boat">Boat</option>
                        <option value="vehicle">Vehicle</option>
                        <option value="medical_supplies">Medical supplies</option>
                        <option value="food_supplies">Food supplies</option>
                        <option value="shelter">Shelter</option>
                        <option value="volunteers">Volunteers</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-muted-foreground">Capacity</label>
                      <Input
                        type="number"
                        min={1}
                        value={newResCap}
                        onChange={(e) => setNewResCap(e.target.value)}
                      />
                    </div>
                    <Button disabled={busy} type="submit">
                      Register
                    </Button>
                  </form>
                </CardContent>
              </Card>

              <Card>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Organization</TableHead>
                      <TableHead>Location</TableHead>
                      <TableHead>Capacity</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(state?.resources ?? []).map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="font-medium">{r.name}</TableCell>
                        <TableCell className="capitalize text-muted-foreground">
                          {r.type.replace("_", " ")}
                        </TableCell>
                        <TableCell className="text-muted-foreground">{r.organization}</TableCell>
                        <TableCell>{r.location_name}</TableCell>
                        <TableCell className="font-mono">
                          {r.capacity} {r.unit}
                        </TableCell>
                        <TableCell>
                          <Badge variant={r.status === "available" ? "success" : "secondary"}>
                            {r.status}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            </div>
          )}

          {tab === "assignments" && (
            <div className="space-y-3">
              {(state?.assignments ?? []).length === 0 ? (
                <Card>
                  <CardContent className="py-10 text-center text-xs text-muted-foreground">
                    No assignments proposed yet. Select an incident and click Propose on a recommended resource.
                  </CardContent>
                </Card>
              ) : (
                (state?.assignments ?? []).map((a) => {
                  const inc = state?.incidents.find((i) => i.id === a.incident_id);
                  const res = state?.resources.find((r) => r.id === a.resource_id);
                  return (
                    <Card key={a.id}>
                      <CardHeader className="pb-2 flex-row items-start justify-between space-y-0">
                        <div>
                          <div className="font-mono text-[10px] text-muted-foreground mb-1">
                            {a.id}
                          </div>
                          <CardTitle>
                            {res?.name || a.resource_id} → {inc?.title || a.incident_id}
                          </CardTitle>
                        </div>
                        <div className="flex items-center gap-2">
                          {a.ai_score !== null && (
                            <Badge variant="secondary" className="font-mono">
                              Score {a.ai_score}
                            </Badge>
                          )}
                          <Badge variant={a.status === "approved" || a.status === "completed" ? "success" : a.status === "rejected" ? "destructive" : "warning"}>
                            {a.status.replaceAll("_", " ")}
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        {a.ai_explanation && (
                          <p className="text-xs text-muted-foreground">{a.ai_explanation}</p>
                        )}
                        <div className="flex flex-wrap gap-2">
                          {a.status === "pending_approval" && (
                            <>
                              <Button
                                size="sm"
                                onClick={async () => {
                                  await decideAssignment(a.id, "approve", "Approved by coordinator");
                                  refresh();
                                }}
                              >
                                Approve dispatch
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={async () => {
                                  await decideAssignment(a.id, "reject", "Rejected by coordinator");
                                  refresh();
                                }}
                              >
                                Reject
                              </Button>
                            </>
                          )}
                          {a.status === "approved" && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={async () => {
                                await decideAssignment(a.id, "en_route", "Team departed");
                                refresh();
                              }}
                            >
                              Mark en route
                            </Button>
                          )}
                          {a.status === "en_route" && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={async () => {
                                await decideAssignment(a.id, "on_scene", "Team arrived");
                                refresh();
                              }}
                            >
                              Mark on scene
                            </Button>
                          )}
                          {a.status === "on_scene" && (
                            <Button
                              size="sm"
                              onClick={async () => {
                                await decideAssignment(a.id, "complete", "Assistance completed");
                                refresh();
                              }}
                            >
                              Complete
                            </Button>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })
              )}
            </div>
          )}

          {tab === "reports" && (
            <Card>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>ID</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead>Summary</TableHead>
                    <TableHead>Linkage</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(state?.reports ?? []).map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-mono text-[11px] text-muted-foreground">
                        {r.id}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          {modalityIcon(r.media[0]?.media_type)}
                          <span className="text-xs">{r.reporter_label}</span>
                        </div>
                      </TableCell>
                      <TableCell>{r.location_name || "Unspecified"}</TableCell>
                      <TableCell className="max-w-md truncate text-muted-foreground">
                        {r.text_content || "(media-only report)"}
                      </TableCell>
                      <TableCell>
                        <Badge variant={r.relationship_type === "conflicts_with" ? "destructive" : "secondary"}>
                          {r.relationship_type || "new"}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}

          {tab === "graph" && (
            <SituationGraphView
              nodes={state?.graph.nodes ?? []}
              edges={state?.graph.edges ?? []}
            />
          )}

          {tab === "query" && (
            <Card>
              <CardHeader>
                <CardTitle>Ask Situation Intelligence</CardTitle>
                <CardDescription>
                  Gemini dynamically calls Situation Graph tools and shows the live evidence trace behind every answer.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "Which reports are conflicting?",
                    "What high-priority incidents need attention?",
                    "Which boats are currently available?",
                    "Give me an operations summary.",
                  ].map((prompt) => (
                    <Button
                      key={prompt}
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      onClick={() => runAsk(prompt)}
                    >
                      {prompt}
                    </Button>
                  ))}
                </div>
                <form onSubmit={handleAsk} className="flex gap-2">
                  <Input
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Ask anything about active incidents, conflicts, or resources..."
                  />
                  <Button disabled={busy} type="submit">
                    <Send className="w-3.5 h-3.5" /> {busy ? "Thinking..." : "Ask"}
                  </Button>
                </form>
                <div className="space-y-3">
                  {qaHistory.map((item, i) => (
                    <div key={i} className="rounded-md border bg-background p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-medium">{item.q}</div>
                        <Badge variant="outline" className="font-mono text-[10px] shrink-0">
                          {item.mode}
                        </Badge>
                      </div>
                      <pre className="text-xs text-muted-foreground whitespace-pre-wrap font-sans leading-relaxed">
                        {item.a}
                      </pre>
                      {item.tool_trace.length > 0 && (
                        <div className="border-t pt-2 space-y-1.5">
                          <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">
                            Tool trace ({item.tool_trace.length})
                          </div>
                          <div className="space-y-1">
                            {item.tool_trace.map((t, idx) => (
                              <div
                                key={idx}
                                className="flex flex-wrap items-center justify-between gap-2 rounded bg-muted/40 px-2.5 py-1 text-[11px]"
                              >
                                <span className="font-mono text-foreground">
                                  {t.tool}({Object.entries(t.args || {})
                                    .filter(([, v]) => v !== null && v !== undefined && v !== "")
                                    .map(([k, v]) => `${k}="${String(v)}"`)
                                    .join(", ")})
                                </span>
                                <span className="text-muted-foreground">{t.result_summary}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {item.cited_incidents.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <span className="text-[10px] text-muted-foreground">Cited:</span>
                          {item.cited_incidents.map((id) => (
                            <Button
                              key={id}
                              variant="secondary"
                              size="sm"
                              className="h-6 px-2 font-mono text-[10px]"
                              onClick={() => {
                                setSelectedIncidentId(id);
                                setTab("incidents");
                              }}
                            >
                              {id}
                            </Button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {tab === "audit" && (
            <Card>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Time</TableHead>
                    <TableHead>Actor</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Entity</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(state?.audit_log ?? []).map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell className="font-mono text-[11px] text-muted-foreground">
                        {new Date(entry.created_at).toLocaleTimeString()}
                      </TableCell>
                      <TableCell>{entry.actor}</TableCell>
                      <TableCell className="font-mono text-[11px]">{entry.action}</TableCell>
                      <TableCell className="font-mono text-[11px] text-muted-foreground">
                        {entry.entity_type}:{entry.entity_id}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </main>

        {/* Right Panel: Situation Intelligence */}
        <aside className="w-full lg:w-64 xl:w-72 border-t lg:border-t-0 lg:border-l bg-card/50 p-3.5 space-y-4 shrink-0 overflow-y-auto overflow-x-hidden">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-xs font-semibold truncate">Situation</span>
              <Badge variant="outline" className="capitalize text-[10px] shrink-0">
                {state?.situation.synthesis.trend || "uncertain"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {state?.situation.synthesis.summary}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => setTab("conflicts")}
              className="rounded-md border bg-background p-2.5 text-left hover:bg-muted/40 transition-colors"
            >
              <div className="text-[11px] text-muted-foreground">Conflicts</div>
              <div className={`text-xl font-semibold mt-0.5 ${openConflicts.length > 0 ? "text-red-400" : ""}`}>
                {openConflicts.length}
              </div>
            </button>
            <div className="rounded-md border bg-background p-2.5">
              <div className="text-[11px] text-muted-foreground">Pending</div>
              <div className="text-xl font-semibold mt-0.5">{pendingAssignments.length}</div>
            </div>
          </div>

          <Separator />

          {(state?.situation.synthesis.unsafe_routes?.length ?? 0) > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-foreground">Unsafe routes</div>
              <div className="space-y-1">
                {state?.situation.synthesis.unsafe_routes.map((r, i) => (
                  <div
                    key={i}
                    className="rounded-md border border-red-500/25 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-300"
                  >
                    {r}
                  </div>
                ))}
              </div>
            </div>
          )}

          {(state?.situation.synthesis.recommended_actions?.length ?? 0) > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-foreground">Recommended actions</div>
              <ul className="space-y-1.5">
                {state?.situation.synthesis.recommended_actions.map((a, i) => (
                  <li key={i} className="text-xs flex items-start gap-2 text-muted-foreground">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                    <span>{a}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {(state?.situation.synthesis.information_gaps?.length ?? 0) > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-foreground">Information gaps</div>
              <ul className="space-y-1 text-xs text-muted-foreground list-disc pl-4">
                {state?.situation.synthesis.information_gaps.map((g, i) => (
                  <li key={i}>{g}</li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>

      {/* Bottom Dock */}
      <footer className="border-t bg-card px-4 py-2 shrink-0">
        <div className="flex items-center gap-2 overflow-x-auto">
          <span className="text-[11px] font-medium text-muted-foreground shrink-0 mr-1">
            Incoming reports
          </span>
          {(state?.reports ?? []).length === 0 ? (
            <span className="text-xs text-muted-foreground">None yet.</span>
          ) : (
            (state?.reports ?? []).slice(0, 6).map((r) => (
              <Button
                key={r.id}
                variant="outline"
                size="sm"
                className="shrink-0 font-normal"
                onClick={() => {
                  if (r.linked_incident_id) setSelectedIncidentId(r.linked_incident_id);
                  setTab("overview");
                }}
              >
                {modalityIcon(r.media[0]?.media_type)}
                <span className="max-w-[190px] truncate">
                  {r.location_name || "Report"}: {r.text_content || "Media"}
                </span>
              </Button>
            ))
          )}
        </div>
      </footer>

      <ReportModal
        open={reportOpen}
        initialLat={pickedCoords?.lat}
        initialLon={pickedCoords?.lon}
        onClose={() => setReportOpen(false)}
        onSubmitted={(incId) => {
          if (incId) setSelectedIncidentId(incId);
          refresh();
        }}
      />
    </div>
  );
}
