"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, FileText, Image as ImageIcon, Mic, Video } from "lucide-react";
import { resolveConflict } from "@/lib/api";
import type { CitizenReport, ConflictRecord, Incident } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";

interface Props {
  conflicts: ConflictRecord[];
  reports: CitizenReport[];
  incidents: Incident[];
  onResolved: () => void;
  onSelectIncident?: (incidentId: string) => void;
}

function modalityIcon(m?: string) {
  if (m === "image") return <ImageIcon className="w-3.5 h-3.5 text-muted-foreground" />;
  if (m === "audio") return <Mic className="w-3.5 h-3.5 text-muted-foreground" />;
  if (m === "video") return <Video className="w-3.5 h-3.5 text-muted-foreground" />;
  return <FileText className="w-3.5 h-3.5 text-muted-foreground" />;
}

function ReportEvidenceCard({
  label,
  report,
  conflictField,
  disabled,
  onAccept,
}: {
  label: string;
  report?: CitizenReport;
  conflictField: string;
  disabled: boolean;
  onAccept?: () => void;
}) {
  if (!report) {
    return (
      <div className="rounded-md border border-dashed bg-background p-3 text-xs text-muted-foreground">
        Original report record not found.
      </div>
    );
  }

  const extractedVal = report.extraction?.[conflictField];
  const facts = Array.isArray(report.extraction?.reported_facts)
    ? (report.extraction.reported_facts as string[])
    : [];

  return (
    <div className="rounded-md border bg-background p-3.5 flex flex-col justify-between gap-3">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {modalityIcon(report.media[0]?.media_type)}
            <span className="text-[11px] font-medium truncate">{label}</span>
          </div>
          <span className="font-mono text-[10px] text-muted-foreground shrink-0">{report.id}</span>
        </div>

        <div className="text-[11px] text-muted-foreground">
          {report.reporter_label} · {new Date(report.created_at).toLocaleTimeString()}
        </div>

        <p className="text-xs leading-relaxed text-foreground">
          {report.text_content || "(media-only report)"}
        </p>

        {extractedVal !== undefined && extractedVal !== null && (
          <div className="flex items-center gap-2 pt-0.5">
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
              {conflictField.replaceAll("_", " ")}:
            </span>
            <Badge variant="outline" className="font-mono text-[10px]">
              {String(extractedVal)}
            </Badge>
          </div>
        )}

        {facts.length > 0 && (
          <ul className="space-y-0.5 text-[11px] text-muted-foreground list-disc pl-4">
            {facts.slice(0, 3).map((f, idx) => (
              <li key={idx}>{f}</li>
            ))}
          </ul>
        )}
      </div>

      {onAccept && (
        <Button size="sm" variant="outline" disabled={disabled} onClick={onAccept} className="w-full">
          Accept this report
        </Button>
      )}
    </div>
  );
}

export default function ConflictResolutionView({
  conflicts,
  reports,
  incidents,
  onResolved,
  onSelectIncident,
}: Props) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showResolved, setShowResolved] = useState(false);

  const openConflicts = conflicts.filter((c) => !c.resolved);
  const resolvedConflicts = conflicts.filter((c) => c.resolved);
  const visible = showResolved ? conflicts : openConflicts;

  const handleResolve = async (
    conflict: ConflictRecord,
    chosenReportId?: string | null,
    markVerified = true
  ) => {
    setBusyId(conflict.id);
    try {
      await resolveConflict(conflict.id, {
        chosen_report_id: chosenReportId ?? null,
        mark_incident_verified: markVerified,
        note: notes[conflict.id] || "",
      });
      setNotes((prev) => ({ ...prev, [conflict.id]: "" }));
      onResolved();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">Conflict resolution</h2>
          <p className="text-xs text-muted-foreground">
            Compare contradictory citizen reports side-by-side before verifying ground truth.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={openConflicts.length > 0 ? "destructive" : "success"}>
            {openConflicts.length} open
          </Badge>
          {resolvedConflicts.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowResolved((v) => !v)}
            >
              {showResolved ? "Hide resolved" : `Show resolved (${resolvedConflicts.length})`}
            </Button>
          )}
        </div>
      </div>

      {visible.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center space-y-1.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-500 mx-auto" />
            <p className="text-sm font-medium">No open conflicts</p>
            <p className="text-xs text-muted-foreground">
              All correlated observations are currently consistent or resolved by a coordinator.
            </p>
          </CardContent>
        </Card>
      ) : (
        visible.map((conflict) => {
          const inc = incidents.find((i) => i.id === conflict.incident_id);
          const repA = reports.find((r) => r.id === conflict.report_a_id);
          const repB = reports.find((r) => r.id === conflict.report_b_id);
          const isBusy = busyId === conflict.id;

          return (
            <Card key={conflict.id}>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2">
                    <Badge variant={conflict.resolved ? "success" : "destructive"}>
                      {conflict.resolved ? (
                        <>
                          <CheckCircle2 className="w-3 h-3" /> Resolved
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="w-3 h-3" /> Conflict
                        </>
                      )}
                    </Badge>
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      {conflict.conflict_field}
                    </Badge>
                    <span className="font-mono text-[10px] text-muted-foreground">{conflict.id}</span>
                  </div>
                  {inc && onSelectIncident && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onSelectIncident(inc.id)}
                    >
                      View incident
                    </Button>
                  )}
                </div>
                <CardTitle>{inc?.title || conflict.incident_id}</CardTitle>
                <CardDescription>{conflict.summary}</CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <ReportEvidenceCard
                    label="Report A (Earlier)"
                    report={repA}
                    conflictField={conflict.conflict_field}
                    disabled={isBusy || conflict.resolved}
                    onAccept={
                      !conflict.resolved && repA
                        ? () => handleResolve(conflict, repA.id, true)
                        : undefined
                    }
                  />
                  <ReportEvidenceCard
                    label="Report B (Contradicting)"
                    report={repB}
                    conflictField={conflict.conflict_field}
                    disabled={isBusy || conflict.resolved}
                    onAccept={
                      !conflict.resolved && repB
                        ? () => handleResolve(conflict, repB.id, true)
                        : undefined
                    }
                  />
                </div>

                {conflict.reasoning && (
                  <div className="rounded-md border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground mr-1.5">AI analysis:</span>
                    {conflict.reasoning}
                  </div>
                )}

                {conflict.resolved ? (
                  <div className="rounded-md border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                    Resolution note: {conflict.resolution_note || "Resolved by coordinator"}
                  </div>
                ) : (
                  <>
                    <Separator />
                    <div className="flex flex-wrap gap-2">
                      <Input
                        value={notes[conflict.id] || ""}
                        onChange={(e) =>
                          setNotes((prev) => ({ ...prev, [conflict.id]: e.target.value }))
                        }
                        placeholder="Optional coordinator resolution note..."
                        className="flex-1 min-w-[200px]"
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={isBusy}
                        onClick={() => handleResolve(conflict, null, false)}
                      >
                        Dismiss conflict
                      </Button>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          );
        })
      )}
    </div>
  );
}
