"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { fetchMatches, proposeAssignment, verifyIncident } from "@/lib/api";
import type { ConflictRecord, Incident, ResourceMatch } from "@/lib/types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";

interface Props {
  incident: Incident;
  conflicts: ConflictRecord[];
  onUpdated: () => void;
}

const STATE_VARIANT: Record<string, "warning" | "info" | "destructive" | "success" | "secondary"> = {
  unverified: "warning",
  corroborated: "info",
  conflicting: "destructive",
  verified_by_coordinator: "success",
  resolved: "secondary",
};

export default function IncidentInspector({ incident, conflicts, onUpdated }: Props) {
  const [matches, setMatches] = useState<ResourceMatch[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const incConflicts = conflicts.filter((c) => c.incident_id === incident.id && !c.resolved);

  useEffect(() => {
    let active = true;
    fetchMatches(incident.id)
      .then((res) => {
        if (active) setMatches(res.matches);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [incident.id, incident.updated_at]);

  const handleVerify = async (state: "verified_by_coordinator" | "conflicting" | "resolved") => {
    setBusy(true);
    try {
      await verifyIncident(incident.id, state, note || `Coordinator marked ${state}`);
      setToast(`Status updated to ${state.replaceAll("_", " ")}.`);
      setNote("");
      onUpdated();
    } finally {
      setBusy(false);
    }
  };

  const handlePropose = async (m: ResourceMatch) => {
    setBusy(true);
    try {
      await proposeAssignment({
        incident_id: incident.id,
        resource_id: m.resource_id,
        reason: `Recommended for ${incident.title}`,
        ai_score: m.score,
        ai_explanation: m.explanation,
      });
      setToast(`Proposed ${m.resource_name}. Review it under Assignments.`);
      onUpdated();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center gap-2 mb-1.5">
          <span className="font-mono text-[11px] text-muted-foreground">{incident.id}</span>
          <Badge variant={STATE_VARIANT[incident.verification_state] || "warning"}>
            {incident.verification_state.replaceAll("_", " ")}
          </Badge>
          <Badge variant="outline" className="capitalize">
            {incident.urgency_estimate} urgency
          </Badge>
        </div>
        <CardTitle className="text-base">{incident.title}</CardTitle>
        <CardDescription>
          {incident.location_name} · {incident.report_count} linked report(s)
          {incident.road_condition ? ` · Road: ${incident.road_condition}` : ""}
          {incident.people_affected !== null
            ? ` · Affected: ${incident.people_affected} (${incident.people_affected_basis})`
            : ""}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {toast && (
          <div className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            {toast}
          </div>
        )}

        {incConflicts.length > 0 && (
          <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-medium text-red-400">
              <AlertTriangle className="h-3.5 w-3.5" /> Conflicting evidence detected
            </div>
            {incConflicts.map((c) => (
              <p key={c.id} className="text-xs text-red-200/90">
                <span className="font-mono text-[10px] mr-1.5 opacity-80">[{c.conflict_field}]</span>
                {c.summary}
              </p>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-md border bg-background p-3 space-y-1.5">
            <div className="text-[11px] font-medium text-foreground">Reported facts</div>
            <ul className="space-y-1 text-xs text-muted-foreground list-disc pl-4">
              {incident.reported_facts.map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-md border bg-background p-3 space-y-1.5">
            <div className="text-[11px] font-medium text-foreground">AI-inferred assessment</div>
            <ul className="space-y-1 text-xs text-muted-foreground list-disc pl-4">
              {incident.ai_inferred.map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          </div>
        </div>

        {incident.missing_information.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-muted-foreground">Missing information</div>
            <div className="flex flex-wrap gap-1.5">
              {incident.missing_information.map((m, i) => (
                <Badge key={i} variant="secondary" className="font-normal">
                  {m}
                </Badge>
              ))}
            </div>
          </div>
        )}

        <Separator />

        <div className="space-y-2">
          <div className="text-[11px] font-medium text-foreground">Coordinator verification</div>
          <div className="flex flex-wrap gap-2">
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional verification note..."
              className="flex-1 min-w-[200px]"
            />
            <Button disabled={busy} onClick={() => handleVerify("verified_by_coordinator")}>
              Verify
            </Button>
            <Button disabled={busy} variant="outline" onClick={() => handleVerify("conflicting")}>
              Flag conflict
            </Button>
            <Button disabled={busy} variant="secondary" onClick={() => handleVerify("resolved")}>
              Resolve
            </Button>
          </div>
        </div>

        <Separator />

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-foreground">
              Recommended resources
            </span>
            <span className="text-[11px] text-muted-foreground">Human approval required</span>
          </div>
          {matches.length === 0 ? (
            <p className="text-xs text-muted-foreground">No available resources match right now.</p>
          ) : (
            <div className="divide-y rounded-md border bg-background">
              {matches.slice(0, 3).map((m) => (
                <div key={m.resource_id} className="p-3 flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-foreground">{m.resource_name}</span>
                      <Badge variant="secondary" className="font-mono text-[10px]">
                        {m.score}
                      </Badge>
                      {m.distance_km !== null && (
                        <span className="text-[11px] text-muted-foreground">{m.distance_km} km</span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">{m.explanation}</p>
                    {m.caveats.map((c, i) => (
                      <p key={i} className="text-[11px] text-amber-300/90">
                        {c}
                      </p>
                    ))}
                  </div>
                  <Button disabled={busy} variant="outline" size="sm" onClick={() => handlePropose(m)}>
                    Propose
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
