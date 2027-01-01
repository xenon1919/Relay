"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { GraphEdge, GraphNode } from "@/lib/types";

interface Props {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

const COLUMNS: { type: string; title: string; dot: string }[] = [
  { type: "report", title: "Reports", dot: "#71717a" },
  { type: "incident", title: "Incidents", dot: "#d97706" },
  { type: "location", title: "Locations", dot: "#a1a1aa" },
  { type: "assistance_request", title: "Needs", dot: "#e4e4e7" },
  { type: "assignment", title: "Assignments", dot: "#3b82f6" },
  { type: "resource", title: "Resources", dot: "#10b981" },
];

function bucketType(t: string): string {
  if (t === "road_condition") return "location";
  if (t === "approval") return "assignment";
  return t;
}

export default function SituationGraphView({ nodes, edges }: Props) {
  if (nodes.length === 0) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-xs text-muted-foreground">
          Situation Graph is empty. Load the demo scenario or submit a report to map entity relationships.
        </CardContent>
      </Card>
    );
  }

  const width = 1060;
  const colX = (idx: number) => 92 + idx * 174;
  const positions = new Map<string, { x: number; y: number; dot: string }>();

  let maxRows = 1;
  COLUMNS.forEach((col, colIdx) => {
    const colNodes = nodes.filter((n) => bucketType(n.node_type) === col.type);
    maxRows = Math.max(maxRows, colNodes.length);
    colNodes.forEach((n, rowIdx) => {
      positions.set(n.id, {
        x: colX(colIdx),
        y: 78 + rowIdx * 72,
        dot:
          n.metadata?.has_conflict === true || n.metadata?.conflict === true
            ? "#ef4444"
            : col.dot,
      });
    });
  });

  const height = Math.max(400, 120 + maxRows * 72);

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
        <div>
          <CardTitle>Situation Graph</CardTitle>
          <CardDescription className="mt-1">
            Typed relationships linking evidence, incidents, locations, needs, resources, and human approvals.
          </CardDescription>
        </div>
        <Badge variant="secondary" className="font-mono">
          {nodes.length} nodes · {edges.length} edges
        </Badge>
      </CardHeader>
      <CardContent className="overflow-auto">
        <svg
          width={width}
          height={height}
          className="min-w-[960px] rounded-md border bg-background"
        >
          <defs>
            <marker id="sg-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#52525b" />
            </marker>
          </defs>

          {COLUMNS.map((col, idx) => (
            <text
              key={col.type}
              x={colX(idx)}
              y={28}
              textAnchor="middle"
              fill="#71717a"
              fontSize={10}
              fontWeight={500}
              style={{ textTransform: "uppercase", letterSpacing: "0.06em" }}
            >
              {col.title}
            </text>
          ))}

          {edges.map((edge) => {
            const s = positions.get(edge.source);
            const t = positions.get(edge.target);
            if (!s || !t) return null;
            const isConflict = edge.relation === "CONFLICTS_WITH";
            return (
              <g key={edge.id}>
                <line
                  x1={s.x + 70}
                  y1={s.y}
                  x2={t.x - 70}
                  y2={t.y}
                  stroke={isConflict ? "#ef4444" : "#27272a"}
                  strokeWidth={isConflict ? 1.75 : 1.2}
                  strokeDasharray={isConflict ? "4,3" : undefined}
                  markerEnd="url(#sg-arrow)"
                />
                <text
                  x={(s.x + t.x) / 2}
                  y={(s.y + t.y) / 2 - 4}
                  textAnchor="middle"
                  fill={isConflict ? "#f87171" : "#52525b"}
                  fontSize={8.5}
                >
                  {edge.relation}
                </text>
              </g>
            );
          })}

          {nodes.map((node) => {
            const pos = positions.get(node.id);
            if (!pos) return null;
            const short = node.label.length > 21 ? node.label.slice(0, 20) + "…" : node.label;
            return (
              <g key={node.id} transform={`translate(${pos.x}, ${pos.y})`}>
                <rect
                  x={-70}
                  y={-20}
                  width={140}
                  height={40}
                  rx={6}
                  fill="#0f0f12"
                  stroke="#27272a"
                  strokeWidth={1}
                />
                <circle cx={-56} cy={-6} r={3} fill={pos.dot} />
                <text x={-48} y={-3} fill="#71717a" fontSize={8.5} fontWeight={500}>
                  {node.node_type.replace("_", " ").toUpperCase()}
                </text>
                <text x={-59} y={11} fill="#e4e4e7" fontSize={10} fontWeight={500}>
                  {short}
                </text>
              </g>
            );
          })}
        </svg>
      </CardContent>
    </Card>
  );
}
