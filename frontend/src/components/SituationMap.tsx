"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import type { Assignment, Incident, Resource } from "@/lib/types";

interface Props {
  incidents: Incident[];
  resources: Resource[];
  assignments: Assignment[];
  selectedIncidentId: string | null;
  onSelectIncident: (id: string) => void;
  onPickLocation?: (lat: number, lon: number) => void;
}

const STATE_COLORS: Record<string, string> = {
  unverified: "#d97706",
  corroborated: "#3b82f6",
  conflicting: "#ef4444",
  verified_by_coordinator: "#10b981",
  resolved: "#71717a",
};

const STATE_LABELS: Record<string, string> = {
  unverified: "Unverified",
  corroborated: "Corroborated",
  conflicting: "Conflicting",
  verified_by_coordinator: "Verified",
  resolved: "Resolved",
};

export default function SituationMap({
  incidents,
  resources,
  assignments,
  selectedIncidentId,
  onSelectIncident,
  onPickLocation,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [12.9725, 77.595],
      zoom: 14,
      zoomControl: true,
    });

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
      className: "relay-dark-tiles",
    }).addTo(map);

    map.on("click", (e) => {
      if (onPickLocation) {
        onPickLocation(Number(e.latlng.lat.toFixed(5)), Number(e.latlng.lng.toFixed(5)));
      }
    });

    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, [onPickLocation]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    // Active assignment routes
    const activeAssignments = assignments.filter((a) =>
      ["approved", "en_route", "on_scene"].includes(a.status)
    );
    for (const asg of activeAssignments) {
      const inc = incidents.find((i) => i.id === asg.incident_id);
      const res = resources.find((r) => r.id === asg.resource_id);
      if (inc?.latitude != null && inc?.longitude != null && res) {
        L.polyline(
          [
            [res.latitude, res.longitude],
            [inc.latitude, inc.longitude],
          ],
          {
            color: "#e4e4e7",
            weight: 1.5,
            dashArray: "4, 5",
            opacity: 0.7,
          }
        ).addTo(layer);
      }
    }

    // Resource markers (crisp rotated squares)
    for (const res of resources) {
      const isAvail = res.status === "available";
      const icon = L.divIcon({
        className: "relay-res-marker",
        html: `<div style="width:10px;height:10px;border-radius:2px;transform:rotate(45deg);background:${
          isAvail ? "#e4e4e7" : "#a1a1aa"
        };border:1.5px solid #09090b;"></div>`,
        iconSize: [10, 10],
        iconAnchor: [5, 5],
      });
      L.marker([res.latitude, res.longitude], { icon })
        .bindPopup(
          `<div style="min-width:170px;font-size:12px;">
            <div style="font-size:10px;color:#a1a1aa;text-transform:uppercase;letter-spacing:0.04em;">Resource · ${res.type.replace("_", " ")}</div>
            <div style="font-weight:600;margin-top:2px;color:#fafafa;">${res.name}</div>
            <div style="font-size:11px;color:#a1a1aa;">${res.organization}</div>
            <div style="font-size:11px;margin-top:6px;color:#d4d4d8;">${res.status} · ${res.capacity} ${res.unit}</div>
          </div>`
        )
        .addTo(layer);
    }

    // Incident markers (clean flat circles with report count)
    for (const inc of incidents) {
      if (inc.latitude == null || inc.longitude == null) continue;
      const color = STATE_COLORS[inc.verification_state] || "#d97706";
      const isSelected = inc.id === selectedIncidentId;
      const size = isSelected ? 22 : 18;

      if (inc.verification_state !== "resolved") {
        L.circle([inc.latitude, inc.longitude], {
          radius: inc.urgency_estimate === "critical" ? 150 : 100,
          color,
          fillColor: color,
          fillOpacity: 0.08,
          weight: isSelected ? 1.25 : 0.75,
          dashArray: inc.verification_state === "unverified" ? "3, 4" : undefined,
        }).addTo(layer);
      }

      const icon = L.divIcon({
        className: "relay-inc-marker",
        html: `<div style="width:${size}px;height:${size}px;border-radius:999px;background:${color};border:${
          isSelected ? "2px solid #ffffff" : "1.5px solid #09090b"
        };display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:600;color:#09090b;">${
          inc.report_count
        }</div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });

      const marker = L.marker([inc.latitude, inc.longitude], { icon }).bindPopup(
        `<div style="min-width:200px;font-size:12px;">
          <div style="font-size:10px;color:${color};font-weight:600;text-transform:uppercase;">${
            STATE_LABELS[inc.verification_state] || inc.verification_state
          } · ${inc.urgency_estimate}</div>
          <div style="font-weight:600;margin-top:2px;color:#fafafa;">${inc.title}</div>
          <div style="font-size:11px;color:#a1a1aa;margin-top:2px;">${inc.location_name} · ${inc.report_count} report(s)</div>
          ${
            inc.has_conflict
              ? `<div style="font-size:11px;color:#f87171;margin-top:5px;">Conflicting evidence flagged</div>`
              : ""
          }
        </div>`
      );
      marker.on("click", () => onSelectIncident(inc.id));
      marker.addTo(layer);
    }

    if (selectedIncidentId) {
      const sel = incidents.find((i) => i.id === selectedIncidentId);
      if (sel?.latitude != null && sel?.longitude != null) {
        map.panTo([sel.latitude, sel.longitude], { animate: true });
      }
    }
  }, [incidents, resources, assignments, selectedIncidentId, onSelectIncident]);

  return (
    <div className="relative w-full h-full min-h-[380px] rounded-lg overflow-hidden border bg-background">
      <div ref={containerRef} className="w-full h-full min-h-[380px]" />

      <div className="absolute bottom-3 left-3 z-[400] bg-card/95 backdrop-blur border rounded-md px-3 py-1.5 text-[11px] text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-amber-600" /> Unverified
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-blue-500" /> Corroborated
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-red-500" /> Conflicting
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-500" /> Verified
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rotate-45 bg-zinc-200 inline-block" /> Resource
        </span>
      </div>

      <div className="absolute top-3 right-3 z-[400] bg-card/90 backdrop-blur border rounded-md px-2.5 py-1 text-[10px] font-medium text-muted-foreground">
        Simulated data · Click map to place report pin
      </div>
    </div>
  );
}
