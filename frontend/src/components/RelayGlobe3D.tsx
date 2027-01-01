"use client";

import { useEffect, useRef } from "react";

interface NodePoint {
  lat: number;
  lon: number;
  color: string;
  size: number;
  pulseOffset: number;
  kind: "incident" | "conflict" | "verified" | "team";
}

const RELAY_NODES: NodePoint[] = [
  { lat: 18, lon: -72, color: "#ef4444", size: 3.4, pulseOffset: 0.0, kind: "conflict" },
  { lat: 37, lon: -122, color: "#f59e0b", size: 3.0, pulseOffset: 1.2, kind: "incident" },
  { lat: 51, lon: 0, color: "#10b981", size: 2.8, pulseOffset: 2.1, kind: "verified" },
  { lat: 13, lon: 77, color: "#3b82f6", size: 3.6, pulseOffset: 0.5, kind: "incident" },
  { lat: 35, lon: 139, color: "#10b981", size: 3.0, pulseOffset: 1.8, kind: "verified" },
  { lat: -23, lon: -46, color: "#f59e0b", size: 2.8, pulseOffset: 3.0, kind: "incident" },
  { lat: 28, lon: 77, color: "#e4e4e7", size: 2.5, pulseOffset: 0.9, kind: "team" },
  { lat: 40, lon: -74, color: "#e4e4e7", size: 2.6, pulseOffset: 2.6, kind: "team" },
  { lat: 1, lon: 103, color: "#3b82f6", size: 2.7, pulseOffset: 1.5, kind: "team" },
  { lat: -33, lon: 151, color: "#10b981", size: 2.6, pulseOffset: 2.9, kind: "verified" },
  { lat: 30, lon: 31, color: "#f59e0b", size: 2.5, pulseOffset: 0.3, kind: "incident" },
  { lat: 48, lon: 2, color: "#e4e4e7", size: 2.2, pulseOffset: 1.9, kind: "team" },
];

const ARCS: [number, number][] = [
  [3, 6],
  [3, 8],
  [0, 7],
  [1, 7],
  [2, 11],
  [2, 10],
  [4, 8],
  [5, 0],
  [6, 10],
  [4, 9],
];

function latLonToVec3(latDeg: number, lonDeg: number) {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  return {
    x: Math.cos(lat) * Math.cos(lon),
    y: Math.sin(lat),
    z: Math.cos(lat) * Math.sin(lon),
  };
}

export default function RelayGlobe3D({ className = "" }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let rotY = -1.1;
    let targetTiltX = 0.28;
    let currentTiltX = 0.28;
    let pointerX = 0;

    // Precompute fibonacci sphere dots for subtle planetary texture
    const surfaceDots: { x: number; y: number; z: number }[] = [];
    const totalDots = 460;
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < totalDots; i++) {
      const y = 1 - (i / (totalDots - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * i;
      surfaceDots.push({ x: Math.cos(theta) * r, y, z: Math.sin(theta) * r });
    }

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const onMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointerX = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 0.45;
      targetTiltX = 0.28 + ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 0.25;
    };
    canvas.addEventListener("mousemove", onMove);

    const project = (v: { x: number; y: number; z: number }, cx: number, cy: number, radius: number) => {
      const cosY = Math.cos(rotY + pointerX);
      const sinY = Math.sin(rotY + pointerX);
      const cosX = Math.cos(currentTiltX);
      const sinX = Math.sin(currentTiltX);

      // Rotate Y
      const x1 = v.x * cosY - v.z * sinY;
      const z1 = v.x * sinY + v.z * cosY;
      const y1 = v.y;

      // Rotate X
      const y2 = y1 * cosX - z1 * sinX;
      const z2 = y1 * sinX + z1 * cosX;

      const perspective = 3.2 / (3.2 - z2);
      return {
        sx: cx + x1 * radius * perspective,
        sy: cy - y2 * radius * perspective,
        z: z2,
        scale: perspective,
      };
    };

    const draw = (time: number) => {
      const t = time * 0.001;
      rotY += 0.0022;
      currentTiltX += (targetTiltX - currentTiltX) * 0.04;

      const w = canvas.getBoundingClientRect().width;
      const h = canvas.getBoundingClientRect().height;
      const cx = w / 2;
      const cy = h / 2;
      const radius = Math.min(w, h) * 0.39;

      ctx.clearRect(0, 0, w, h);

      // Soft atmospheric rim glow
      const rim = ctx.createRadialGradient(cx, cy, radius * 0.72, cx, cy, radius * 1.18);
      rim.addColorStop(0, "rgba(255,255,255,0.03)");
      rim.addColorStop(0.65, "rgba(255,255,255,0.015)");
      rim.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = rim;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.18, 0, Math.PI * 2);
      ctx.fill();

      // Subtle outer orbital ring
      ctx.strokeStyle = "rgba(255,255,255,0.08)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.09, 0, Math.PI * 2);
      ctx.stroke();

      // Sphere silhouette outline
      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      // Surface lattice dots
      for (const dot of surfaceDots) {
        const p = project(dot, cx, cy, radius);
        if (p.z < -0.25) continue;
        const alpha = Math.max(0.04, (p.z + 0.35) * 0.24);
        ctx.fillStyle = `rgba(228,228,231,${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, 1.05 * p.scale, 0, Math.PI * 2);
        ctx.fill();
      }

      // Great-circle transmission arcs between nodes
      const projectedNodes = RELAY_NODES.map((n) => ({
        ...n,
        vec: latLonToVec3(n.lat, n.lon),
        proj: project(latLonToVec3(n.lat, n.lon), cx, cy, radius),
      }));

      for (let i = 0; i < ARCS.length; i++) {
        const [aIdx, bIdx] = ARCS[i];
        const a = projectedNodes[aIdx];
        const b = projectedNodes[bIdx];
        if (a.proj.z < -0.45 && b.proj.z < -0.45) continue;

        const steps = 28;
        ctx.beginPath();
        for (let s = 0; s <= steps; s++) {
          const u = s / steps;
          const lx = a.vec.x + (b.vec.x - a.vec.x) * u;
          const ly = a.vec.y + (b.vec.y - a.vec.y) * u;
          const lz = a.vec.z + (b.vec.z - a.vec.z) * u;
          const len = Math.hypot(lx, ly, lz) || 1;
          const arch = 1 + Math.sin(u * Math.PI) * 0.22;
          const p = project(
            { x: (lx / len) * arch, y: (ly / len) * arch, z: (lz / len) * arch },
            cx,
            cy,
            radius
          );
          if (s === 0) ctx.moveTo(p.sx, p.sy);
          else ctx.lineTo(p.sx, p.sy);
        }
        const visibility = Math.max(0.08, (Math.max(a.proj.z, b.proj.z) + 0.5) * 0.35);
        ctx.strokeStyle = `rgba(212,212,216,${visibility.toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.stroke();

        // Moving signal pulse dot along the arc
        const pulseU = (t * 0.28 + i * 0.17) % 1;
        const px = a.vec.x + (b.vec.x - a.vec.x) * pulseU;
        const py = a.vec.y + (b.vec.y - a.vec.y) * pulseU;
        const pz = a.vec.z + (b.vec.z - a.vec.z) * pulseU;
        const pLen = Math.hypot(px, py, pz) || 1;
        const pArch = 1 + Math.sin(pulseU * Math.PI) * 0.22;
        const pp = project(
          { x: (px / pLen) * pArch, y: (py / pLen) * pArch, z: (pz / pLen) * pArch },
          cx,
          cy,
          radius
        );
        if (pp.z > -0.25) {
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(pp.sx, pp.sy, 1.9, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Draw active incident / resource nodes
      for (const n of projectedNodes) {
        if (n.proj.z < -0.2) continue;
        const pulse = (Math.sin(t * 2.4 + n.pulseOffset) + 1) * 0.5;
        ctx.strokeStyle = n.color;
        ctx.globalAlpha = 0.18 + pulse * 0.28;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(n.proj.sx, n.proj.sy, n.size + 4 + pulse * 6, 0, Math.PI * 2);
        ctx.stroke();

        ctx.globalAlpha = Math.min(1, 0.55 + (n.proj.z + 0.2) * 0.6);
        ctx.fillStyle = n.color;
        ctx.beginPath();
        ctx.arc(n.proj.sx, n.proj.sy, n.size * n.proj.scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("mousemove", onMove);
    };
  }, []);

  return <canvas ref={canvasRef} className={`w-full h-full block cursor-grab active:cursor-grabbing ${className}`} />;
}
