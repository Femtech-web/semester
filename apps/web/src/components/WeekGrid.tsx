"use client";
import { useEffect, useState } from "react";
import { Check, Lock, CircleDashed, AlertCircle, ArrowDownToLine } from "lucide-react";
import type { WeekState } from "@/lib/planData";

type Week = { index: number; startsAt: number; state: WeekState; funder: string | null };

const hue = (addr: string) => [...addr].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

/** "You" or "Sponsor 1, 2, …" in the order sponsors first appear in the calendar, so people aren't shown as addresses. */
export function sponsorLabels(weeks: { funder: string | null }[], you?: string) {
  const labels = new Map<string, string>();
  for (const w of weeks) if (w.funder && !labels.has(w.funder)) labels.set(w.funder, w.funder === you ? "You" : `Sponsor ${[...labels.values()].filter((l) => l !== "You").length + 1}`);
  return labels;
}

export function Avatar({ addr, label, size = 22 }: { addr: string; label?: string; size?: number }) {
  return (
    <span title={label ?? addr} className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white" style={{ width: size, height: size, minWidth: size, minHeight: size, fontSize: size * 0.42, background: `hsl(${hue(addr)} 38% 38%)` }}>
      {label ? (label.startsWith("Sponsor ") ? label.slice(8) : label.slice(0, 1).toUpperCase()) : ""}
    </span>
  );
}

export function useNow(tick = 1000) {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => { const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), tick); return () => clearInterval(t); }, [tick]);
  return now;
}

export function untilText(secs: number) {
  if (secs <= 0) return "now";
  const d = Math.floor(secs / 86400), h = Math.floor((secs % 86400) / 3600), m = Math.floor((secs % 3600) / 60), s = secs % 60;
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s.toString().padStart(2, "0")}s`;
  return `${s}s`;
}

const STYLE: Record<WeekState, { tile: string; label: string; icon: React.ReactNode }> = {
  paid: { tile: "bg-forest text-white border-forest", label: "Paid", icon: <Check size={15} strokeWidth={2.5} /> },
  ready: { tile: "bg-green text-white border-green", label: "Due", icon: <ArrowDownToLine size={15} /> },
  prepaid: { tile: "bg-mint text-forest border-mint", label: "Prepaid", icon: <Lock size={14} /> },
  unfunded: { tile: "bg-paper text-amber border-amber/40 border-dashed", label: "Open", icon: <CircleDashed size={15} /> },
  missed: { tile: "bg-red-soft text-red border-red/20", label: "Missed", icon: <AlertCircle size={15} /> },
};

/** The semester at a glance: one tile per week, the next payout ringed. */
export function WeekGrid({ weeks, periodSecs, you, compact = false, onOpenWeek }: { weeks: Week[]; periodSecs: number; you?: string | null; compact?: boolean; onOpenWeek?: (index: number) => void }) {
  const now = useNow();
  const demo = periodSecs < 3600;
  const next = weeks.find((w) => w.startsAt > now && w.funder);
  const labels = sponsorLabels(weeks, you ?? undefined);
  const fmt = (ts: number) => new Date(ts * 1000).toLocaleString(undefined, demo ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short" });
  return (
    <div>
      <ol className={`grid gap-2 ${compact ? "grid-cols-7" : "grid-cols-4 sm:grid-cols-7"}`}>
        {weeks.map((w) => {
          const st = STYLE[w.state];
          const isNext = next?.index === w.index;
          const clickable = onOpenWeek && w.state === "unfunded";
          return (
            <li key={w.index}>
              <button
                type="button"
                disabled={!clickable}
                onClick={() => clickable && onOpenWeek!(w.index)}
                aria-label={`Week ${w.index + 1}: ${st.label}${w.funder ? `, prepaid by ${labels.get(w.funder) ?? "a sponsor"}` : ""}`}
                className={`relative flex w-full flex-col justify-between rounded-xl border text-left transition ${st.tile} ${compact ? "aspect-square p-2" : "aspect-[4/5] p-2.5"} ${isNext ? "next-ring ring-2 ring-gold ring-offset-2 ring-offset-paper" : ""} ${clickable ? "cursor-pointer hover:border-amber hover:bg-amber-soft" : ""}`}
              >
                <span className="flex items-center justify-between">
                  <span className={`font-semibold tabular ${compact ? "text-[12px]" : "text-[13px]"}`}>{w.index + 1}</span>
                  {st.icon}
                </span>
                {compact ? (
                  <span className="flex justify-end">{w.funder ? <span className="h-2 w-2 rounded-full ring-1 ring-white/70" style={{ background: `hsl(${hue(w.funder)} 38% 38%)` }} /> : null}</span>
                ) : (
                  <span className="flex items-end justify-between gap-1">
                    <span className="text-[11px] leading-tight opacity-80">{fmt(w.startsAt)}</span>
                    {w.funder ? <Avatar addr={w.funder} label={labels.get(w.funder)} size={18} /> : null}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
      {(
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
          {(["paid", "prepaid", "unfunded", "missed"] as WeekState[]).map((k) => (
            <span key={k} className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-sm border ${STYLE[k].tile}`} />{STYLE[k].label}</span>
          ))}
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm ring-2 ring-gold" />Next payout</span>
        </div>
      )}
    </div>
  );
}
