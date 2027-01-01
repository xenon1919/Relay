"use client";

import { useEffect, useState } from "react";
import { Upload, Image as ImageIcon, Mic, Video } from "lucide-react";
import { submitReport } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface Props {
  open: boolean;
  initialLat?: number | null;
  initialLon?: number | null;
  onClose: () => void;
  onSubmitted: (incidentId?: string) => void;
}

export default function ReportModal({
  open,
  initialLat,
  initialLon,
  onClose,
  onSubmitted,
}: Props) {
  const [text, setText] = useState("");
  const [reporter, setReporter] = useState("Citizen Reporter (SIMULATED)");
  const [locationName, setLocationName] = useState("");
  const [lat, setLat] = useState("12.9722");
  const [lon, setLon] = useState("77.5938");
  const [categoryHint, setCategoryHint] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialLat != null) setLat(String(initialLat));
    if (initialLon != null) setLon(String(initialLon));
  }, [initialLat, initialLon]);

  const applyPreset = (presetText: string, loc: string, pLat: string, pLon: string, cat: string) => {
    setText(presetText);
    setLocationName(loc);
    setLat(pLat);
    setLon(pLon);
    setCategoryHint(cat);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!text.trim() && files.length === 0) {
      setError("Enter a description or attach a photo, audio, or video file.");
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
      const incId = (res?.incident as { id?: string } | undefined)?.id;
      setText("");
      setFiles([]);
      onSubmitted(incId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Submit citizen report</DialogTitle>
          <DialogDescription>
            Attach text, photos, audio, or video. Records are labeled as simulated demo data.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                applyPreset(
                  "My street is flooded waist-deep. Three families are unable to leave their houses.",
                  "Oak Street",
                  "12.9722",
                  "77.5938",
                  "stranded_people"
                )
              }
            >
              Stranded families
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                applyPreset(
                  "Oak Street looks passable now, cars are passing slowly without issue.",
                  "Oak Street",
                  "12.9720",
                  "77.5935",
                  "road_blocked"
                )
              }
            >
              Conflicting road report
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                applyPreset(
                  "Elderly patient needs insulin urgently at Riverbend Apartments; ground floor is flooded.",
                  "Riverbend Apartments",
                  "12.9761",
                  "77.5992",
                  "medical_emergency"
                )
              }
            >
              Medical emergency
            </Button>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Description</label>
            <Textarea
              rows={3}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Describe the situation, water level, and assistance needed..."
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Location</label>
              <Input
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                placeholder="e.g. Oak Street"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Reporter</label>
              <Input value={reporter} onChange={(e) => setReporter(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Latitude</label>
              <Input value={lat} onChange={(e) => setLat(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Longitude</label>
              <Input value={lon} onChange={(e) => setLon(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Category</label>
              <select
                value={categoryHint}
                onChange={(e) => setCategoryHint(e.target.value)}
                className="flex h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="">Auto-detect</option>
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
            <label className="text-xs font-medium text-foreground">Evidence attachments</label>
            <label className="flex flex-col items-center justify-center rounded-md border border-dashed bg-background p-4 cursor-pointer hover:bg-muted/40 transition-colors">
              <div className="flex items-center gap-2.5 text-muted-foreground mb-1">
                <ImageIcon className="w-4 h-4" />
                <Mic className="w-4 h-4" />
                <Video className="w-4 h-4" />
                <Upload className="w-4 h-4" />
              </div>
              <span className="text-xs text-muted-foreground">
                Upload images, audio notes, or video clips
              </span>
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

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? "Processing..." : "Process report"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
