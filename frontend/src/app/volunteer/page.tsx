"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, RefreshCw, Truck } from "lucide-react";
import { createResource, decideAssignment, fetchState } from "@/lib/api";
import type { RelayState } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";

export default function VolunteerPage() {
  const [state, setState] = useState<RelayState | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [type, setType] = useState("boat");
  const [org, setOrg] = useState("Community Flood Volunteers (SIMULATED)");
  const [locationName, setLocationName] = useState("East Canal Pier");
  const [capacity, setCapacity] = useState("6");
  const [msg, setMsg] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await fetchState();
      setState(data);
    } catch {
      // ignore offline
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const approvedAssignments = (state?.assignments ?? []).filter((a) =>
    ["approved", "en_route", "on_scene", "completed"].includes(a.status)
  );

  const handleProgress = async (
    assignmentId: string,
    action: "en_route" | "on_scene" | "complete",
    note: string
  ) => {
    setBusyId(assignmentId);
    try {
      await decideAssignment(assignmentId, action, note, "Volunteer Field Team");
      await refresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusyId("register");
    setMsg(null);
    try {
      await createResource({
        name,
        type,
        organization: org,
        location_name: locationName,
        latitude: 12.9725 + (Math.random() - 0.5) * 0.015,
        longitude: 77.595 + (Math.random() - 0.5) * 0.015,
        capacity: Number(capacity) || 1,
        unit: type === "food_supplies" ? "meals" : type === "shelter" ? "beds" : "people",
      });
      setName("");
      setMsg("Resource registered and visible to emergency coordinators.");
      await refresh();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="h-12 border-b bg-card px-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/" className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5">
            <ArrowLeft className="w-3.5 h-3.5" /> Coordinator Console
          </Link>
          <span className="font-semibold text-sm tracking-tight">RELAY</span>
          <Badge variant="info">Volunteer & Partner Ops · Simulated</Badge>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/report">
            <Button variant="outline" size="sm">Citizen report</Button>
          </Link>
          <Button variant="ghost" size="icon" onClick={refresh} title="Refresh">
            <RefreshCw className="w-3.5 h-3.5" />
          </Button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-4 md:p-6 space-y-6">
        <section className="space-y-3">
          <div>
            <h1 className="text-base font-semibold">Approved assignments</h1>
            <p className="text-xs text-muted-foreground">
              Only coordinator-approved assignments appear here. Update your field status as you respond.
            </p>
          </div>

          {approvedAssignments.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center space-y-1.5">
                <Truck className="w-5 h-5 text-muted-foreground mx-auto" />
                <p className="text-sm font-medium">No approved dispatches yet</p>
                <p className="text-xs text-muted-foreground">
                  Once a coordinator approves a resource match in the Coordinator Console, it appears here for field teams.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {approvedAssignments.map((a) => {
                const inc = state?.incidents.find((i) => i.id === a.incident_id);
                const res = state?.resources.find((r) => r.id === a.resource_id);
                const isBusy = busyId === a.id;
                return (
                  <Card key={a.id}>
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-mono text-[10px] text-muted-foreground">{a.id}</span>
                        <Badge variant={a.status === "completed" ? "success" : "info"}>
                          {a.status.replaceAll("_", " ")}
                        </Badge>
                      </div>
                      <CardTitle>{inc?.title || a.incident_id}</CardTitle>
                      <CardDescription>
                        {inc?.location_name} · Unit: {res?.name || a.resource_id}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {a.ai_explanation && (
                        <p className="text-xs text-muted-foreground">{a.ai_explanation}</p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        {a.status === "approved" && (
                          <Button
                            size="sm"
                            disabled={isBusy}
                            onClick={() => handleProgress(a.id, "en_route", "Team departed staging area")}
                          >
                            Start en route
                          </Button>
                        )}
                        {a.status === "en_route" && (
                          <Button
                            size="sm"
                            disabled={isBusy}
                            onClick={() => handleProgress(a.id, "on_scene", "Team arrived on scene")}
                          >
                            Mark on scene
                          </Button>
                        )}
                        {a.status === "on_scene" && (
                          <Button
                            size="sm"
                            disabled={isBusy}
                            onClick={() => handleProgress(a.id, "complete", "Assistance completed")}
                          >
                            Mark completed
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </section>

        <Separator />

        <Card>
          <CardHeader>
            <CardTitle>Register available resource</CardTitle>
            <CardDescription>
              Share boats, vehicles, medical supplies, shelter capacity, or volunteer teams with coordinators.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleRegister} className="space-y-3">
              {msg && (
                <div className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  {msg}
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Resource name</label>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Harbor Rescue Skiff 4"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Organization</label>
                  <Input value={org} onChange={(e) => setOrg(e.target.value)} />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Type</label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value)}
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
                  <label className="text-xs font-medium">Staging location</label>
                  <Input value={locationName} onChange={(e) => setLocationName(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Capacity</label>
                  <Input
                    type="number"
                    min={1}
                    value={capacity}
                    onChange={(e) => setCapacity(e.target.value)}
                  />
                </div>
              </div>
              <Button type="submit" disabled={busyId === "register"}>
                Register resource
              </Button>
            </form>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
