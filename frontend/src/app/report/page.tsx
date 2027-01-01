"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Image as ImageIcon,
  MapPin,
  Mic,
  Upload,
  Video,
} from "lucide-react";
import { fetchState, submitReport } from "@/lib/api";
import type { Incident } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

interface SubmittedTracking {
  reportId: string;
  incidentId: string;
  title: string;
  location: string;
  relationship: string;
}

const STATE_VARIANT: Record<string, "warning" | "info" | "destructive" | "success" | "secondary"> = {
  unverified: "warning",
  corroborated: "info",
  conflicting: "destructive",
  verified_by_coordinator: "success",
  resolved: "secondary",
};

export default function CitizenReportPage() {
  const [text, setText] = useState("");
  const [reporter, setReporter] = useState("Citizen Reporter (SIMULATED)");
  const [locationName, setLocationName] = useState("");
  const [lat, setLat] = useState("12.9722");
  const [lon, setLon] = useState("77.5938");
  const [categoryHint, setCategoryHint] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tracked, setTracked] = useState<SubmittedTracking[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);

  useEffect(() => {
    fetchState()
      .then((s) => setIncidents(s.incidents))
      .catch(() => {});
  }, [tracked.length]);

  const useGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus("Geolocation unavailable in this browser.");
      return;
    }
    setGpsStatus("Getting location...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(5));
        setLon(pos.coords.longitude.toFixed(5));
        setGpsStatus("GPS coordinates captured.");
      },
      () => {
        setGpsStatus("Permission denied — enter location manually.");
      }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!text.trim() && files.length === 0) {
      setError("Describe the situation or attach a photo, audio clip, or video.");
      return;
    }
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append("text_content", text);
      fd.append("reporter_label", reporter);
      fd.append("location_name", locationName);
      if (lat) fd.append("latitude", lat);
      if (lon) fd.append("longitude", lon);
      fd.append("category_hint", categoryHint);
      fd.append("is_simulated", "true");
      files.forEach((f) => fd.append("files", f));
      const res = await submitReport(fd);
      const report = res.report as { id: string; relationship_type?: string };
      const incident = res.incident as Incident;
      setTracked((prev) => [
        {
          reportId: report.id,
          incidentId: incident.id,
          title: incident.title,
          location: incident.location_name,
          relationship: report.relationship_type || "new_incident",
        },
        ...prev,
      ]);
      setText("");
      setFiles([]);
      const latest = await fetchState();
      setIncidents(latest.incidents);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit report.");
    } finally {
      setLoading(false);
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
          <Badge variant="warning">Citizen Reporting · Simulated</Badge>
        </div>
        <Link href="/volunteer">
          <Button variant="outline" size="sm">Volunteer view</Button>
        </Link>
      </header>

      <main className="max-w-xl mx-auto p-4 md:p-6 space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Report a flood incident</CardTitle>
            <CardDescription>
              Share what you see using text, photos, voice recordings, or video. Gemini extracts structured details for emergency coordinators.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium">What is happening?</label>
                <Textarea
                  rows={4}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Example: My street is flooded knee-deep. Two elderly residents need help leaving the ground floor."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Street or landmark</label>
                  <Input
                    value={locationName}
                    onChange={(e) => setLocationName(e.target.value)}
                    placeholder="e.g. Oak Street"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Category (optional)</label>
                  <select
                    value={categoryHint}
                    onChange={(e) => setCategoryHint(e.target.value)}
                    className="flex h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                  >
                    <option value="">Auto-detect with Gemini</option>
                    <option value="flooding">Flooding</option>
                    <option value="stranded_people">Stranded people</option>
                    <option value="road_blocked">Road blocked</option>
                    <option value="medical_emergency">Medical emergency</option>
                    <option value="shelter_need">Shelter need</option>
                    <option value="supply_need">Supply need</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium">Location coordinates</label>
                  <Button type="button" variant="ghost" size="sm" onClick={useGps}>
                    <MapPin className="w-3 h-3" /> Use my GPS
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Input value={lat} onChange={(e) => setLat(e.target.value)} placeholder="Latitude" />
                  <Input value={lon} onChange={(e) => setLon(e.target.value)} placeholder="Longitude" />
                </div>
                {gpsStatus && <p className="text-[11px] text-muted-foreground">{gpsStatus}</p>}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium">Your label (optional)</label>
                <Input value={reporter} onChange={(e) => setReporter(e.target.value)} />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium">Photos, voice notes, or video</label>
                <label className="flex flex-col items-center justify-center rounded-md border border-dashed bg-background p-5 cursor-pointer hover:bg-muted/40 transition-colors">
                  <div className="flex items-center gap-3 text-muted-foreground mb-1.5">
                    <ImageIcon className="w-4 h-4" />
                    <Mic className="w-4 h-4" />
                    <Video className="w-4 h-4" />
                    <Upload className="w-4 h-4" />
                  </div>
                  <span className="text-xs text-muted-foreground">Tap to attach evidence</span>
                  <input
                    type="file"
                    multiple
                    accept="image/*,audio/*,video/*"
                    className="hidden"
                    onChange={(e) => setFiles(Array.from(e.target.files || []))}
                  />
                </label>
                {files.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {files.map((f, idx) => (
                      <Badge key={idx} variant="secondary">
                        {f.name}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>

              {error && (
                <div className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                  {error}
                </div>
              )}

              <Button type="submit" disabled={loading} className="w-full" size="lg">
                {loading ? "Analyzing & submitting..." : "Submit report"}
              </Button>
            </form>
          </CardContent>
        </Card>

        {tracked.length > 0 && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle>Your submitted reports</CardTitle>
              <CardDescription>Live verification status from emergency coordinators.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {tracked.map((item) => {
                const liveInc = incidents.find((i) => i.id === item.incidentId);
                const state = liveInc?.verification_state || "unverified";
                return (
                  <div
                    key={item.reportId}
                    className="rounded-md border bg-background p-3 flex items-start justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span className="truncate">{item.title}</span>
                      </div>
                      <div className="text-[11px] text-muted-foreground font-mono">
                        {item.reportId} → {item.incidentId} ({item.relationship})
                      </div>
                    </div>
                    <Badge variant={STATE_VARIANT[state] || "warning"}>
                      {state.replaceAll("_", " ")}
                    </Badge>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}
