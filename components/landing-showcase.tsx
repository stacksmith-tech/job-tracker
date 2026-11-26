"use client";

import { useEffect, useRef, useState } from "react";
import {
  BellRing,
  BookmarkPlus,
  Check,
  Compass,
  Kanban,
  Mail,
  Sparkles,
  Trophy,
} from "lucide-react";
import { CompanyAvatar } from "@/components/company-avatar";

type DemoTab = "board" | "radar" | "discover";

type DemoStage = "Wishlist" | "Applied" | "Interview" | "Offer";

const STAGES: DemoStage[] = ["Wishlist", "Applied", "Interview", "Offer"];

const STAGE_PILL: Record<DemoStage, { dot: string; pill: string }> = {
  Offer: {
    dot: "bg-emerald-400",
    pill: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/25",
  },
  Interview: {
    dot: "bg-sky-400",
    pill: "bg-sky-500/15 text-sky-200 ring-sky-400/25",
  },
  Applied: {
    dot: "bg-indigo-400",
    pill: "bg-indigo-500/15 text-indigo-200 ring-indigo-400/25",
  },
  Wishlist: {
    dot: "bg-violet-400",
    pill: "bg-violet-500/15 text-violet-200 ring-violet-400/25",
  },
};

const INITIAL_BOARD_ROWS: Array<{
  company: string;
  url: string;
  role: string;
  meta: string;
  stage: DemoStage;
}> = [
  {
    company: "Vercel",
    url: "https://vercel.com",
    role: "Senior Frontend Engineer",
    meta: "Offer received · 3 notes",
    stage: "Offer",
  },
  {
    company: "Linear",
    url: "https://linear.app",
    role: "Full Stack Engineer",
    meta: "Follow-up draft ready · Due tomorrow",
    stage: "Interview",
  },
  {
    company: "Stripe",
    url: "https://stripe.com",
    role: "Product Engineer",
    meta: "88% resume match · Check-in in 5d",
    stage: "Applied",
  },
  {
    company: "Figma",
    url: "https://figma.com",
    role: "Design Systems Engineer",
    meta: "Watched company board · Remote",
    stage: "Wishlist",
  },
];

const DISCOVER_DEMO = [
  {
    company: "Anthropic",
    url: "https://anthropic.com",
    role: "Software Engineer, Product",
    location: "San Francisco / Hybrid",
    score: 92,
    skills: ["TypeScript", "React", "Python", "SQL"],
  },
  {
    company: "Databricks",
    url: "https://databricks.com",
    role: "Backend Systems Engineer",
    location: "Remote (US)",
    score: 84,
    skills: ["Go", "Java", "SQL"],
  },
];

export function LandingShowcase() {
  const [tab, setTab] = useState<DemoTab>("board");
  const [rows, setRows] = useState(INITIAL_BOARD_ROWS);
  const [savedCompanies, setSavedCompanies] = useState<Record<string, boolean>>({});
  const [copiedDemo, setCopiedDemo] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  function cycleStage(company: string) {
    setRows((prev) =>
      prev.map((row) => {
        if (row.company !== company) return row;
        const nextIdx = (STAGES.indexOf(row.stage) + 1) % STAGES.length;
        return { ...row, stage: STAGES[nextIdx]! };
      })
    );
  }

  return (
    <div className="relative">
      {/* Ambient aurora halo behind card */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-3 rounded-3xl bg-gradient-to-tr from-emerald-500/20 via-sky-500/15 to-indigo-500/20 blur-2xl"
      />

      {/* Floating glass pill (desktop) */}
      <div className="animate-float-slow pointer-events-none absolute -top-4 right-5 z-10 hidden items-center gap-1.5 rounded-full border border-emerald-400/30 bg-zinc-900/90 px-3 py-1 text-[11px] font-medium text-emerald-300 shadow-lg backdrop-blur md:inline-flex">
        <Trophy className="size-3.5 text-emerald-400" />
        <span>Interactive preview — click stages below</span>
      </div>

      <div className="relative overflow-hidden rounded-2xl border border-white/12 bg-[#151619] p-4 text-zinc-50 shadow-2xl sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage: "radial-gradient(currentColor 1px, transparent 1px)",
            backgroundSize: "22px 22px",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-20 h-64 w-64 rounded-full bg-sky-400/10 blur-3xl"
        />

        <div className="relative flex flex-col gap-4">
          {/* Interactive tab switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div
              role="tablist"
              aria-label="Product preview"
              className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-1"
            >
              {(
                [
                  ["board", "Pipeline", Kanban],
                  ["radar", "Follow-Up Radar", BellRing],
                  ["discover", "Skill Match", Compass],
                ] as const
              ).map(([id, label, Icon], index, allTabs) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    id={`preview-tab-${id}`}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-controls={`preview-panel-${id}`}
                    tabIndex={active ? 0 : -1}
                    onClick={() => setTab(id)}
                    onKeyDown={(event) => {
                      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") {
                        return;
                      }
                      event.preventDefault();
                      const delta = event.key === "ArrowRight" ? 1 : -1;
                      const nextId =
                        allTabs[(index + delta + allTabs.length) % allTabs.length]![0];
                      setTab(nextId);
                      document.getElementById(`preview-tab-${nextId}`)?.focus();
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
                      active
                        ? "bg-white text-zinc-950 shadow-xs"
                        : "text-zinc-400 hover:text-zinc-100"
                    }`}
                  >
                    <Icon aria-hidden="true" className="size-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            <span className="text-[11px] text-zinc-400">
              {tab === "board"
                ? "Click any stage pill"
                : tab === "radar"
                  ? "Auto-scheduled 7d / 3d"
                  : "Local resume matching"}
            </span>
          </div>

          {tab === "board" ? (
            <div
              id="preview-panel-board"
              role="tabpanel"
              aria-labelledby="preview-tab-board"
              className="flex flex-col gap-2.5 animate-in fade-in duration-150"
            >
              {rows.map((item) => {
                const style = STAGE_PILL[item.stage];
                return (
                  <div
                    key={item.company}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 transition-colors hover:bg-white/[0.07]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <CompanyAvatar company={item.company} url={item.url} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-zinc-50">
                          {item.company}
                        </p>
                        <p className="truncate text-xs text-zinc-400">
                          {item.role} · {item.meta}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => cycleStage(item.company)}
                      aria-label={`Cycle ${item.company} stage, currently ${item.stage}`}
                      title="Click to cycle stage"
                      className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 ${style.pill}`}
                    >
                      <span className={`size-1.5 rounded-full ${style.dot}`} />
                      {item.stage}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : null}

          {tab === "radar" ? (
            <div
              id="preview-panel-radar"
              role="tabpanel"
              aria-labelledby="preview-tab-radar"
              className="flex flex-col gap-3 animate-in fade-in duration-150"
            >
              <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5">
                <div className="flex items-center gap-2.5">
                  <CompanyAvatar company="Linear" url="https://linear.app" />
                  <div>
                    <p className="text-sm font-medium text-zinc-50">
                      Linear · Full Stack Engineer
                    </p>
                    <p className="text-xs text-amber-200/90">
                      Interview stage idle 5d — check-in recommended
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-medium text-amber-200">
                  Due today
                </span>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-xs leading-relaxed text-zinc-300">
                <div className="mb-2 flex items-center justify-between border-b border-white/10 pb-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-zinc-200">
                    <Mail className="size-3.5 text-sky-400" />
                    Following up: Full Stack Engineer interview at Linear
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCopiedDemo(true);
                      if (copyTimerRef.current !== null) {
                        window.clearTimeout(copyTimerRef.current);
                      }
                      copyTimerRef.current = window.setTimeout(
                        () => setCopiedDemo(false),
                        1800
                      );
                    }}
                    className="rounded-md border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium text-zinc-100 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                  >
                    {copiedDemo ? "Copied!" : "Copy draft"}
                  </button>
                </div>
                <p className="text-zinc-400">
                  Hi [Hiring Team], thank you again for speaking with me about
                  the Full Stack Engineer role at Linear. I wanted to check in
                  on next steps and share that I remain very excited about the
                  team…
                </p>
              </div>
            </div>
          ) : null}

          {tab === "discover" ? (
            <div
              id="preview-panel-discover"
              role="tabpanel"
              aria-labelledby="preview-tab-discover"
              className="flex flex-col gap-2.5 animate-in fade-in duration-150"
            >
              {DISCOVER_DEMO.map((job) => {
                const isSaved = Boolean(savedCompanies[job.company]);
                return (
                  <div
                    key={job.company}
                    className="flex flex-col gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <CompanyAvatar company={job.company} url={job.url} />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-zinc-50">
                            {job.role}
                          </p>
                          <p className="truncate text-xs text-zinc-400">
                            {job.company} · {job.location}
                          </p>
                        </div>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 ring-1 ring-emerald-400/30">
                        <Sparkles className="size-3" />
                        {job.score}% match
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1">
                        {job.skills.map((skill) => (
                          <span
                            key={skill}
                            className="rounded-md bg-emerald-500/12 px-2 py-0.5 text-[11px] font-medium text-emerald-200 ring-1 ring-emerald-400/20"
                          >
                            {skill}
                          </span>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setSavedCompanies((prev) => ({
                            ...prev,
                            [job.company]: !prev[job.company],
                          }))
                        }
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                          isSaved
                            ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/30"
                            : "bg-white text-zinc-950 hover:bg-zinc-200"
                        }`}
                      >
                        {isSaved ? (
                          <>
                            <Check className="size-3" />
                            Saved
                          </>
                        ) : (
                          <>
                            <BookmarkPlus className="size-3" />
                            Save role
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
