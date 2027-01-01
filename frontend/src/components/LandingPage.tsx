"use client";

import Link from "next/link";
import { useState } from "react";
import { motion, AnimatePresence, useScroll, useSpring } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  Compass,
  Layers,
  MapPin,
  ShieldCheck,
  Sparkles,
  Users,
  AlertTriangle,
  Play,
  Building2,
  HeartHandshake,
  Radio,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import RelayGlobe3D from "@/components/RelayGlobe3D";
import RelayLogo from "@/components/RelayLogo";

const WALKTHROUGH_STEPS = [
  {
    id: "gather",
    step: "01",
    label: "Gather Reports",
    title: "Every voice, photo, and video becomes a clear incident brief.",
    description:
      "Residents and scouts submit updates from the field in plain language or with phone photos and voice notes. RELAY organizes every detail instantly—separating confirmed observations from missing information.",
    highlight: "Oak Street · 3 families unable to exit · Water rising",
    meta: "Photo + Voice + Text unified",
    accent: "text-amber-300",
    dot: "bg-amber-500",
    cards: [
      { label: "Reported fact", value: "Waist-deep standing water reported at Oak Street" },
      { label: "Still needed", value: "Exact house numbers & medical care status" },
      { label: "Readiness", value: "Flagged for coordinator review (never auto-confirmed)" },
    ],
  },
  {
    id: "verify",
    step: "02",
    label: "Spot Conflicts",
    title: "Catch contradictory updates before sending teams into danger.",
    description:
      "When one caller reports a road impassable and another says traffic is moving, RELAY puts both reports side by side so your duty officer decides what is safe—no silent overwriting.",
    highlight: "Conflict flagged · Road accessibility at Oak Street",
    meta: "Side-by-side evidence review",
    accent: "text-red-400",
    dot: "bg-red-500",
    cards: [
      { label: "Earlier report", value: "Volunteer scout: road completely impassable for cars" },
      { label: "Later report", value: "Anonymous caller: road looks passable now" },
      { label: "Decision", value: "Held in review until verified by your coordinator" },
    ],
  },
  {
    id: "match",
    step: "03",
    label: "Match Resources",
    title: "Pair the right boat, crew, or clinic kit in seconds.",
    description:
      "RELAY evaluates proximity, team capacity, and current availability across partner organizations—giving clear plain-English explanations and operational caveats for every recommendation.",
    highlight: "Community Dinghy Unit 2 · 0.9 km away · Capacity 5",
    meta: "Suitability & proximity ranked",
    accent: "text-blue-400",
    dot: "bg-blue-500",
    cards: [
      { label: "Recommended unit", value: "River Rescue Boat Alpha (8-person capacity)" },
      { label: "Staging point", value: "North Marina Dock · Ready for dispatch" },
      { label: "Caveat noted", value: "Verify north access route due to open road conflict" },
    ],
  },
  {
    id: "approve",
    step: "04",
    label: "Approve & Dispatch",
    title: "People stay in command. Every decision is traceable.",
    description:
      "No resource leaves staging without explicit human sign-off. Approved assignments appear directly inside the Field Teams workspace with real-time progress tracking and a complete activity log.",
    highlight: "Approved by Duty Officer · Team en route",
    meta: "Full accountability trail",
    accent: "text-emerald-400",
    dot: "bg-emerald-500",
    cards: [
      { label: "Authorization", value: "Approved by Duty Coordinator Rao" },
      { label: "Field status", value: "En route → On scene → Completed" },
      { label: "Accountability", value: "Timestamped in the permanent activity log" },
    ],
  },
];

export default function LandingPage() {
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const activeStep = WALKTHROUGH_STEPS[activeStepIdx];
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, { stiffness: 180, damping: 28, restDelta: 0.001 });

  const handleStageMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ x: -py * 6, y: px * 8 });
  };

  const resetTilt = () => setTilt({ x: 0, y: 0 });

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 selection:bg-zinc-200 selection:text-zinc-900 overflow-x-hidden">
      {/* Subtle architectural grid + ambient radial top wash */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <div
          className="absolute inset-0 opacity-[0.045]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)",
            backgroundSize: "56px 56px",
          }}
        />
        <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[460px] rounded-full bg-zinc-200/[0.06] blur-[120px]" />
      </div>

      {/* Subtle top scroll progress bar */}
      <motion.div
        style={{ scaleX: smoothProgress, transformOrigin: "0%" }}
        className="fixed top-0 left-0 right-0 h-[2px] bg-zinc-200 z-[60] pointer-events-none"
      />

      {/* Top Navigation */}
      <header className="sticky top-0 z-50 border-b border-zinc-800/80 bg-[#09090b]/80 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center hover:opacity-90 transition-opacity">
            <RelayLogo size={28} />
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-xs text-zinc-400">
            <a href="#walkthrough" className="hover:text-white transition-colors">
              How it works
            </a>
            <a href="#solutions" className="hover:text-white transition-colors">
              Solutions
            </a>
            <Link href="/report" className="hover:text-white transition-colors">
              Submit Report
            </Link>
            <Link href="/volunteer" className="hover:text-white transition-colors">
              Field Teams
            </Link>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link href="/login">
              <Button variant="ghost" size="sm" className="text-zinc-300 hover:text-white">
                Sign in
              </Button>
            </Link>
            <Link href="/console">
              <Button size="sm" className="bg-zinc-100 text-zinc-950 hover:bg-zinc-200">
                Open Command Center
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="relative z-10">
        {/* Hero Section */}
        <section className="max-w-6xl mx-auto px-5 pt-14 pb-20 md:pt-20 md:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 space-y-6 text-left"
            >
              <Badge
                variant="outline"
                className="border-zinc-800 bg-zinc-900/70 text-zinc-300 px-3 py-1 rounded-full text-[11px] font-normal"
              >
                <Sparkles className="w-3 h-3 mr-1.5 text-zinc-300" />
                Live Disaster Intelligence · Urban Flooding MVP
              </Badge>

              <h1 className="text-4xl sm:text-5xl md:text-[56px] font-semibold tracking-tight leading-[1.05] text-white">
                Understand the disaster as it unfolds.
              </h1>

              <p className="text-sm sm:text-base text-zinc-400 max-w-xl leading-relaxed">
                RELAY transforms fragmented citizen reports, voice notes, and field photos into one calm, verified operational picture—so response teams act faster with humans always in command.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link href="/console">
                  <Button size="lg" className="bg-zinc-100 text-zinc-950 hover:bg-zinc-200 h-11 px-6">
                    Launch Command Center
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                </Link>
                <a href="#walkthrough">
                  <Button
                    size="lg"
                    variant="outline"
                    className="h-11 px-6 border-zinc-800 bg-zinc-900/40 text-zinc-200 hover:bg-zinc-900"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Interactive walkthrough
                  </Button>
                </a>
              </div>
            </motion.div>

            {/* Live Interactive 3D Signal Globe + Floating Stickers */}
            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.9, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 relative h-[360px] sm:h-[430px] flex items-center justify-center"
            >
              <RelayGlobe3D />

              {/* Floating minimalist sticker: Live Signal */}
              <motion.div
                animate={{ y: [0, -7, 0], rotate: [-4, -2, -4] }}
                transition={{ duration: 4.8, repeat: Infinity, ease: "easeInOut" }}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-zinc-950/90 backdrop-blur px-3 py-1 text-[10px] font-medium tracking-wide text-emerald-300 shadow-xl absolute top-8 left-2"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                LIVE SIGNAL
              </motion.div>

              {/* Floating minimalist sticker: Conflict Guard */}
              <motion.div
                animate={{ y: [0, 8, 0], rotate: [3, 5, 3] }}
                transition={{ duration: 5.4, repeat: Infinity, ease: "easeInOut" }}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-zinc-950/90 backdrop-blur px-3 py-1 text-[10px] font-medium tracking-wide text-amber-200 shadow-xl absolute top-20 right-0"
              >
                <AlertTriangle className="w-3 h-3" />
                CONFLICT GUARD
              </motion.div>

              {/* Floating minimalist sticker: Human Verified */}
              <motion.div
                animate={{ y: [0, -6, 0], rotate: [-2, 0, -2] }}
                transition={{ duration: 5.0, repeat: Infinity, ease: "easeInOut", delay: 0.4 }}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-950/90 backdrop-blur px-3 py-1 text-[10px] font-medium tracking-wide text-zinc-100 shadow-xl absolute bottom-16 left-4"
              >
                <ShieldCheck className="w-3 h-3 text-emerald-400" />
                HUMAN-APPROVED
              </motion.div>

              <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 inline-flex items-center gap-3 rounded-full border border-zinc-800 bg-zinc-950/85 backdrop-blur px-3.5 py-1.5 text-[10px] text-zinc-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500" /> Conflict
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> Incoming
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Verified
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-zinc-200" /> Team
                </span>
              </div>
            </motion.div>
          </div>

          {/* 3D Floating Command Center Preview Stage */}
          <motion.div
            initial={{ opacity: 0, y: 36, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.85, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
            className="mt-16 max-w-5xl mx-auto"
            style={{ perspective: "1400px" }}
            onMouseMove={handleStageMove}
            onMouseLeave={resetTilt}
          >
            <motion.div
              animate={{ rotateX: tilt.x, rotateY: tilt.y }}
              transition={{ type: "spring", stiffness: 120, damping: 20 }}
              style={{ transformStyle: "preserve-3d" }}
              className="relative rounded-2xl border border-zinc-800 bg-zinc-950/90 shadow-[0_40px_120px_-20px_rgba(0,0,0,0.85)] overflow-hidden"
            >
              {/* Mock window chrome */}
              <div className="h-10 border-b border-zinc-800/80 bg-zinc-900/60 px-4 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
                  <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
                  <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
                </div>
                <span className="text-[11px] text-zinc-500">RELAY Command Center · Live Situation View</span>
                <span className="inline-flex items-center gap-1.5 text-[10px] text-emerald-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Ready
                </span>
              </div>

              {/* Stylized elevated preview grid */}
              <div className="p-5 sm:p-7 grid grid-cols-1 md:grid-cols-12 gap-4 text-left">
                <div className="md:col-span-8 rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 relative overflow-hidden min-h-[250px] flex flex-col justify-between">
                  <div
                    className="absolute inset-0 opacity-20"
                    style={{
                      backgroundImage:
                        "radial-gradient(circle at 35% 45%, rgba(239,68,68,0.28), transparent 36%), radial-gradient(circle at 68% 62%, rgba(59,130,246,0.22), transparent 32%), radial-gradient(circle at 52% 28%, rgba(16,185,129,0.22), transparent 28%)",
                    }}
                  />
                  <div className="relative flex items-center justify-between">
                    <span className="text-xs font-medium text-zinc-200">Active District Overview</span>
                    <Badge variant="outline" className="border-zinc-700 text-zinc-300 text-[10px]">
                      3 active zones
                    </Badge>
                  </div>

                  {/* Floating pins */}
                  <div className="relative my-6 grid grid-cols-3 gap-3">
                    <motion.div
                      animate={{ y: [0, -5, 0] }}
                      transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
                      className="rounded-lg border border-red-500/30 bg-zinc-950/90 p-3 shadow-lg"
                    >
                      <div className="flex items-center gap-1.5 text-[10px] text-red-400 font-medium mb-1">
                        <AlertTriangle className="w-3 h-3" /> Conflict
                      </div>
                      <div className="text-xs font-medium text-white">Oak Street</div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">3 linked reports</div>
                    </motion.div>
                    <motion.div
                      animate={{ y: [0, 5, 0] }}
                      transition={{ duration: 5.2, repeat: Infinity, ease: "easeInOut" }}
                      className="rounded-lg border border-amber-500/30 bg-zinc-950/90 p-3 shadow-lg"
                    >
                      <div className="flex items-center gap-1.5 text-[10px] text-amber-300 font-medium mb-1">
                        <MapPin className="w-3 h-3" /> Priority
                      </div>
                      <div className="text-xs font-medium text-white">Riverbend Apts</div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">Medical supply need</div>
                    </motion.div>
                    <motion.div
                      animate={{ y: [0, -4, 0] }}
                      transition={{ duration: 4.8, repeat: Infinity, ease: "easeInOut" }}
                      className="rounded-lg border border-emerald-500/30 bg-zinc-950/90 p-3 shadow-lg"
                    >
                      <div className="flex items-center gap-1.5 text-[10px] text-emerald-400 font-medium mb-1">
                        <CheckCircle2 className="w-3 h-3" /> Verified
                      </div>
                      <div className="text-xs font-medium text-white">Harbor Bridge</div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">Shelter team ready</div>
                    </motion.div>
                  </div>

                  <div className="relative flex flex-wrap items-center gap-4 text-[11px] text-zinc-400">
                    <span>6 response units standing by</span>
                    <span>•</span>
                    <span>Human approval enabled</span>
                  </div>
                </div>

                <div className="md:col-span-4 space-y-3">
                  <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 space-y-2">
                    <div className="text-[11px] text-zinc-400">Executive summary</div>
                    <div className="text-sm font-medium text-white leading-snug">
                      1 route conflict needs coordinator sign-off before dispatch.
                    </div>
                    <div className="pt-1 flex items-center justify-between text-[11px] text-zinc-400">
                      <span>Pending reviews</span>
                      <span className="text-white font-medium">2 items</span>
                    </div>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 space-y-2">
                    <div className="text-[11px] text-zinc-400">Best resource match</div>
                    <div className="text-sm font-medium text-white">River Rescue Boat Alpha</div>
                    <p className="text-[11px] text-zinc-400">
                      0.9 km away · 8-person capacity · awaiting approval
                    </p>
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>

          {/* Metrics Strip */}
          <div className="mt-14 max-w-4xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-6 border-t border-zinc-800/80 pt-8 text-center">
            {[
              { value: "4 formats", label: "Text, photo, voice & video" },
              { value: "Side-by-side", label: "Conflict verification" },
              { value: "100%", label: "Human-approved dispatch" },
              { value: "3 workspaces", label: "Command, Public & Field" },
            ].map((m) => (
              <div key={m.label}>
                <div className="text-xl font-semibold text-white">{m.value}</div>
                <div className="text-xs text-zinc-400 mt-0.5">{m.label}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Seamless Marquee Capabilities Ticker */}
        <div className="border-y border-zinc-800/80 bg-zinc-950/70 py-3.5 overflow-hidden">
          <motion.div
            animate={{ x: ["0%", "-50%"] }}
            transition={{ duration: 28, repeat: Infinity, ease: "linear" }}
            className="flex items-center gap-10 whitespace-nowrap w-max text-xs tracking-wide uppercase text-zinc-400"
          >
            {[
              "Multimodal Field Intake",
              "Side-by-Side Conflict Checks",
              "Human-Approved Dispatch",
              "Live District Map",
              "Accountability Log",
              "Public & Field Workspaces",
              "Resource Matching",
              "Multimodal Field Intake",
              "Side-by-Side Conflict Checks",
              "Human-Approved Dispatch",
              "Live District Map",
              "Accountability Log",
              "Public & Field Workspaces",
              "Resource Matching",
            ].map((item, idx) => (
              <span key={idx} className="inline-flex items-center gap-3">
                <span className="w-1.5 h-1.5 rounded-full bg-zinc-600" />
                <span>{item}</span>
              </span>
            ))}
          </motion.div>
        </div>

        {/* Interactive Walkthrough Tutorial */}
        <section id="walkthrough" className="border-t border-zinc-800/80 py-24">
          <div className="max-w-6xl mx-auto px-5 space-y-12">
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.5 }}
              className="max-w-2xl space-y-3"
            >
              <div className="text-xs uppercase tracking-widest text-zinc-400">
                Interactive walkthrough
              </div>
              <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-white">
                How RELAY guides a response from first report to completion.
              </h2>
              <p className="text-sm text-zinc-400 leading-relaxed">
                Select each stage below to see how your team stays calm, informed, and in control during fast-moving emergencies.
              </p>
            </motion.div>

            {/* Stepper Tabs */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {WALKTHROUGH_STEPS.map((s, idx) => {
                const active = idx === activeStepIdx;
                return (
                  <button
                    key={s.id}
                    onClick={() => setActiveStepIdx(idx)}
                    className={`relative rounded-xl border p-4 text-left transition-colors ${
                      active
                        ? "border-zinc-600 bg-zinc-900"
                        : "border-zinc-800/80 bg-zinc-950/60 hover:bg-zinc-900/50"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[11px] font-mono text-zinc-500">{s.step}</span>
                      <span className={`w-2 h-2 rounded-full ${active ? s.dot : "bg-zinc-700"}`} />
                    </div>
                    <div className={`text-sm font-medium ${active ? "text-white" : "text-zinc-400"}`}>
                      {s.label}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Animated Stage Preview */}
            <AnimatePresence mode="wait">
              <motion.div
                key={activeStep.id}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                className="rounded-2xl border border-zinc-800 bg-zinc-950 p-6 md:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
              >
                <div className="lg:col-span-6 space-y-4">
                  <span className={`text-xs font-medium ${activeStep.accent}`}>
                    Step {activeStep.step} — {activeStep.label}
                  </span>
                  <h3 className="text-2xl font-semibold tracking-tight text-white leading-snug">
                    {activeStep.title}
                  </h3>
                  <p className="text-sm text-zinc-400 leading-relaxed">
                    {activeStep.description}
                  </p>
                  <div className="pt-2 flex flex-wrap items-center gap-3">
                    <Link href="/console">
                      <Button size="sm" className="bg-zinc-100 text-zinc-950 hover:bg-zinc-200">
                        Try it live in Command Center
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Button>
                    </Link>
                    {activeStepIdx < WALKTHROUGH_STEPS.length - 1 && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-zinc-300"
                        onClick={() => setActiveStepIdx((i) => i + 1)}
                      >
                        Next step
                      </Button>
                    )}
                  </div>
                </div>

                <div className="lg:col-span-6 space-y-3">
                  <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <span className={`w-2.5 h-2.5 rounded-full ${activeStep.dot}`} />
                      <span className="text-xs font-medium text-white">{activeStep.highlight}</span>
                    </div>
                    <span className="text-[11px] text-zinc-400 hidden sm:inline">{activeStep.meta}</span>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5">
                    {activeStep.cards.map((c) => (
                      <div
                        key={c.label}
                        className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1"
                      >
                        <span className="text-xs text-zinc-400">{c.label}</span>
                        <span className="text-xs font-medium text-zinc-100 sm:text-right">
                          {c.value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </section>

        {/* Value Pillars */}
        <section className="border-t border-zinc-800/80 py-24">
          <div className="max-w-6xl mx-auto px-5 space-y-12">
            <div className="max-w-2xl space-y-3">
              <div className="text-xs uppercase tracking-widest text-zinc-400">Why teams choose RELAY</div>
              <h2 className="text-3xl font-semibold tracking-tight text-white">
                Calm software for high-stakes moments.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[
                {
                  icon: <Layers className="w-5 h-5 text-zinc-200" />,
                  title: "Clarity instead of noise",
                  desc: "Duplicates and related updates roll into one living incident record so coordinators see what actually changed.",
                },
                {
                  icon: <ShieldCheck className="w-5 h-5 text-zinc-200" />,
                  title: "Accountable by design",
                  desc: "RELAY never auto-verifies rumors or auto-dispatches crews. Your leadership approves every critical action.",
                },
                {
                  icon: <Compass className="w-5 h-5 text-zinc-200" />,
                  title: "Ready for every stakeholder",
                  desc: "Dedicated, simple experiences for residents reporting danger, field teams responding, and leadership overseeing operations.",
                },
              ].map((item) => (
                <motion.div
                  key={item.title}
                  initial={{ opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.3 }}
                  whileHover={{ y: -4 }}
                  transition={{ duration: 0.35 }}
                  className="rounded-2xl border border-zinc-800 bg-zinc-950 p-6 space-y-3 hover:border-zinc-700 transition-colors"
                >
                  <div className="w-10 h-10 rounded-xl border border-zinc-800 bg-zinc-900 flex items-center justify-center">
                    {item.icon}
                  </div>
                  <h3 className="text-base font-semibold text-white">{item.title}</h3>
                  <p className="text-xs text-zinc-400 leading-relaxed">{item.desc}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* Solutions by Role */}
        <section id="solutions" className="border-t border-zinc-800/80 py-24">
          <div className="max-w-6xl mx-auto px-5 space-y-10">
            <div className="max-w-2xl space-y-3">
              <div className="text-xs uppercase tracking-widest text-zinc-400">Solutions</div>
              <h2 className="text-3xl font-semibold tracking-tight text-white">
                One platform, tailored to every role.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[
                {
                  icon: <Building2 className="w-5 h-5" />,
                  title: "Emergency Coordinators",
                  desc: "Monitor live districts, resolve conflicting field reports, and approve resource dispatches with a complete record.",
                  cta: "Open Command Center",
                  href: "/console",
                },
                {
                  icon: <HeartHandshake className="w-5 h-5" />,
                  title: "Field Teams & Volunteers",
                  desc: "Register boats, vehicles, supplies, or shelter beds. Receive approved assignments and update progress on the move.",
                  cta: "Open Field Teams",
                  href: "/volunteer",
                },
                {
                  icon: <Radio className="w-5 h-5" />,
                  title: "Residents & Communities",
                  desc: "Report flooding quickly from any phone using text, photos, voice notes, or video—and track verification status.",
                  cta: "Submit a Report",
                  href: "/report",
                },
              ].map((sol) => (
                <Link
                  key={sol.title}
                  href={sol.href}
                  className="group rounded-2xl border border-zinc-800 bg-zinc-950 p-6 flex flex-col justify-between gap-6 hover:border-zinc-600 transition-colors"
                >
                  <div className="space-y-3">
                    <div className="w-10 h-10 rounded-xl border border-zinc-800 bg-zinc-900 flex items-center justify-center text-zinc-200">
                      {sol.icon}
                    </div>
                    <h3 className="text-base font-semibold text-white">{sol.title}</h3>
                    <p className="text-xs text-zinc-400 leading-relaxed">{sol.desc}</p>
                  </div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200 group-hover:translate-x-0.5 transition-transform">
                    {sol.cta}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="border-t border-zinc-800/80 py-24">
          <div className="max-w-4xl mx-auto px-5 text-center space-y-6">
            <Users className="w-6 h-6 text-zinc-300 mx-auto" />
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-white">
              See how RELAY handles a live urban flood scenario.
            </h2>
            <p className="text-sm text-zinc-400 max-w-xl mx-auto">
              Step through six realistic events, resolve a conflicting road report, and approve a rescue dispatch—in under three minutes.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link href="/console">
                <Button size="lg" className="bg-zinc-100 text-zinc-950 hover:bg-zinc-200 h-11 px-6">
                  Open Command Center
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </Link>
              <Link href="/login">
                <Button size="lg" variant="outline" className="h-11 px-6 border-zinc-800">
                  Sign in with demo account
                </Button>
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-zinc-800/80 py-10 bg-zinc-950/60">
        <div className="max-w-6xl mx-auto px-5 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <div className="flex items-center gap-2">
            <RelayLogo size={22} />
            <span>·</span>
            <span>Disaster Intelligence & Response Coordination</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/console" className="hover:text-zinc-200 transition-colors">
              Command Center
            </Link>
            <Link href="/report" className="hover:text-zinc-200 transition-colors">
              Public Report
            </Link>
            <Link href="/volunteer" className="hover:text-zinc-200 transition-colors">
              Field Teams
            </Link>
            <Link href="/admin" className="hover:text-zinc-200 transition-colors">
              Admin Portal
            </Link>
            <Link href="/login" className="hover:text-zinc-200 transition-colors">
              Sign in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
