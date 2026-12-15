"use client";
import { ArrowRight, Clock3, Users } from "lucide-react";
import { Avatar, WeekGrid, sponsorLabels, untilText, useNow } from "@/components/WeekGrid";
import { money, type PlanMeta } from "@/lib/plan";
import type { PlanData } from "@/lib/planData";

export function nextPayout(plan: PlanData, now: number) {
  return plan.weeks.find((w) => w.startsAt > now && w.funder) ?? null;
}

export function PlanCard({ plan, meta, href }: { plan: PlanData; meta: PlanMeta; href?: string }) {
  const now = useNow();
  const funded = plan.weeks.filter((w) => w.funder).length;
  const total = plan.weeks.length;
  const next = nextPayout(plan, now);
  const sponsors = [...new Set(plan.weeks.map((w) => w.funder).filter(Boolean))] as string[];
  const labels = sponsorLabels(plan.weeks);
  return (
    <div className="rounded-[32px] border border-line bg-card p-5 shadow-[0_30px_80px_-40px_rgba(15,61,46,0.35)] sm:p-7">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-forest font-display text-[20px] font-semibold text-white">{meta.name.slice(0, 1)}</span>
        <div>
          <p className="text-[16px] font-semibold">{meta.name}&apos;s semester</p>
          <p className="text-[13px] text-muted">{money(meta.weeklyLocal, meta.currency)} a week · {total} weeks</p>
        </div>
      </div>
      <div className="mt-6 flex items-end justify-between">
        <p className="font-display text-[40px] font-semibold leading-none tabular">{funded}<span className="text-[22px] text-faint"> / {total}</span></p>
        <p className="pb-1 text-[13px] text-muted">weeks prepaid</p>
      </div>
      <div className="mt-3 flex h-2 gap-[3px] overflow-hidden rounded-full">
        {plan.weeks.map((w) => <span key={w.index} className={`flex-1 ${w.state === "paid" ? "bg-forest" : w.funder ? "bg-green" : w.state === "missed" ? "bg-red/50" : "bg-line"}`} />)}
      </div>
      <div className="mt-6"><WeekGrid compact weeks={plan.weeks} periodSecs={plan.schedule.periodSecs} /></div>
      <div className="mt-6 grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-paper p-3.5">
          <p className="flex items-center gap-1.5 text-[12px] text-muted"><Clock3 size={13} /> Next allowance</p>
          <p className="mt-1 text-[15px] font-semibold tabular">{next ? `in ${untilText(next.startsAt - now)}` : "none scheduled"}</p>
        </div>
        <div className="rounded-2xl bg-paper p-3.5">
          <p className="flex items-center gap-1.5 text-[12px] text-muted"><Users size={13} /> Sponsors</p>
          <div className="mt-1 flex -space-x-1.5">{sponsors.slice(0, 6).map((s) => <span key={s} className="rounded-full ring-2 ring-paper"><Avatar addr={s} label={labels.get(s)} /></span>)}</div>
        </div>
      </div>
      {href ? <a href={href} className="mt-5 flex items-center justify-between rounded-2xl bg-forest px-5 py-4 text-[15px] font-semibold text-white hover:bg-forest-2">Prepay a week for {meta.name}<ArrowRight size={18} /></a> : null}
    </div>
  );
}
