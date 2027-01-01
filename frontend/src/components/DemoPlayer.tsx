"use client";

import { useEffect, useState } from "react";
import { Play, RefreshCw, RotateCcw } from "lucide-react";
import { fetchDemoSteps, resetDemo, runDemoStep, type DemoStepMeta } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface Props {
  onStepComplete: (incidentId: string, isConflict: boolean) => void;
  onResetComplete: () => void;
}

export default function DemoPlayer({ onStepComplete, onResetComplete }: Props) {
  const [steps, setSteps] = useState<DemoStepMeta[]>([]);
  const [nextStep, setNextStep] = useState(0);
  const [running, setRunning] = useState(false);
  const [lastEvent, setLastEvent] = useState<string | null>(null);

  useEffect(() => {
    fetchDemoSteps()
      .then(setSteps)
      .catch(() => {});
  }, []);

  if (steps.length === 0) return null;

  const isDone = nextStep >= steps.length;
  const currentMeta = !isDone ? steps[nextStep] : null;

  const handleNext = async () => {
    if (isDone || running) return;
    setRunning(true);
    try {
      const res = await runDemoStep(nextStep);
      const rel = res.result.correlation.relationship_type;
      setLastEvent(
        `Step ${nextStep + 1}: ${res.meta.label} → ${res.result.incident.title} (${rel})`
      );
      setNextStep((n) => n + 1);
      onStepComplete(res.result.incident.id, res.result.correlation.is_conflict);
    } finally {
      setRunning(false);
    }
  };

  const handleRestart = async () => {
    setRunning(true);
    try {
      await resetDemo();
      setNextStep(0);
      setLastEvent(null);
      onResetComplete();
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="rounded-lg border bg-card px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 min-w-0">
        <Badge variant="secondary" className="font-mono text-[10px] shrink-0">
          Demo {Math.min(nextStep, steps.length)}/{steps.length}
        </Badge>
        <div className="min-w-0">
          <div className="text-xs font-medium truncate">
            {running
              ? `Running step ${nextStep + 1}: ${currentMeta?.label}...`
              : lastEvent
              ? lastEvent
              : `Next: ${currentMeta?.label}`}
          </div>
          {currentMeta && !running && (
            <div className="text-[11px] text-muted-foreground truncate">
              {currentMeta.summary}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {nextStep > 0 && (
          <Button variant="ghost" size="sm" disabled={running} onClick={handleRestart}>
            <RotateCcw className="w-3 h-3" /> Restart
          </Button>
        )}
        <Button size="sm" disabled={running || isDone} onClick={handleNext}>
          {running ? (
            <RefreshCw className="w-3 h-3 animate-spin" />
          ) : (
            <Play className="w-3 h-3" />
          )}
          {isDone ? "Scenario complete" : running ? "Analyzing..." : `Play step ${nextStep + 1}`}
        </Button>
      </div>
    </div>
  );
}
