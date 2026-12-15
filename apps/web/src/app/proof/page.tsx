"use client";
import { useEffect, useState } from "react";
import { CheckCircle2, XCircle, HelpCircle, ExternalLink, RefreshCw, Ban, ShieldCheck, Scissors } from "lucide-react";
import { Card, Footer, Header, Pill, Source } from "@/components/ui";
import checks from "@/data/contribution-checks.json";
import lifecycle from "@/data/lifecycle.json";

type Result = { group: string; label: string; status: "verified" | "failed" | "unverified"; detail: string; source?: string; link?: string };

const ICON = {
  verified: <CheckCircle2 size={18} className="shrink-0 text-green" />,
  failed: <XCircle size={18} className="shrink-0 text-red" />,
  unverified: <HelpCircle size={18} className="shrink-0 text-faint" />,
};

export default function Proof() {
  const [results, setResults] = useState<Result[] | null>(null);
  const [at, setAt] = useState("");
  const [busy, setBusy] = useState(false);
  const run = () => { setBusy(true); fetch("/api/verify").then((r) => r.json()).then((d) => { setResults(d.results); setAt(d.at ?? ""); }).finally(() => setBusy(false)); };
  useEffect(run, []);
  const groups = results ? [...new Set(results.map((r) => r.group))] : [];
  const count = (s: Result["status"]) => results?.filter((r) => r.status === s).length ?? 0;
  const L = lifecycle as unknown as { at: string; schedule: string; steps: { id: string; title: string; kind: string; data?: any }[] };
  const liveChecks = L.steps.filter((s) => s.kind === "check");
  const rows = checks.rows as unknown as { token: string; verdict: string; marketCostPct: number; coinGeckoCoinId: string | null; reasons: string[]; reserveUsd: number | null }[];

  return (
    <>
      <Header />
      <main className="mx-auto w-full max-w-5xl px-4 sm:px-6">
        <section className="rise">
          <Pill tone="green"><ShieldCheck size={12} />No wallet needed</Pill>
          <h1 className="mt-4 font-display text-[40px] font-semibold leading-[1.02] tracking-tight sm:text-[54px]">Don&apos;t trust us. Check.</h1>
          <p className="mt-4 max-w-2xl text-[17px] leading-relaxed text-muted">Every check below is run now, from this server: it reads the program, the plans and each evidence transaction from Solana devnet, and calls our own API. The market-check cards further down are recorded snapshots. No mainnet funds ever moved.</p>
        </section>

        <Card className="mt-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <Pill tone="green"><CheckCircle2 size={12} />{count("verified")} verified</Pill>
              <Pill tone="red"><XCircle size={12} />{count("failed")} failed</Pill>
              <Pill tone="faint"><HelpCircle size={12} />{count("unverified")} couldn&apos;t check</Pill>
            </div>
            <button onClick={run} disabled={busy} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-forest"><RefreshCw size={14} className={busy ? "animate-spin" : ""} />{busy ? "Checking Solana…" : `Checked ${at ? new Date(at).toLocaleTimeString() : ""}`}</button>
          </div>
          {!results ? <p className="mt-6 text-[14px] text-muted">Reading devnet…</p> : groups.map((g) => (
            <div key={g} className="mt-6">
              <h2 className="text-[13px] font-semibold uppercase tracking-wider text-faint">{g}</h2>
              <ul className="mt-2 divide-y divide-line">
                {results.filter((r) => r.group === g).map((r, i) => (
                  <li key={i} className="flex gap-3 py-3">
                    {ICON[r.status]}
                    <div className="min-w-0 flex-1">
                      <p className="text-[14.5px] font-medium">{r.label} {r.source ? <span className="ml-1 rounded-full bg-paper px-1.5 py-0.5 align-middle text-[10.5px] font-medium uppercase tracking-wide text-faint">{r.source}</span> : null}</p>
                      <p className="mt-0.5 break-words text-[13px] leading-relaxed text-muted">{r.detail}</p>
                    </div>
                    {r.link ? <a href={r.link} target="_blank" rel="noreferrer" aria-label="Open in explorer" className="shrink-0 text-forest"><ExternalLink size={15} /></a> : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </Card>

        <section className="mt-10">
          <h2 className="font-display text-[28px] font-semibold">The market checks in that semester</h2>
          <p className="mt-2 text-[14.5px] text-muted">Recorded when the semester ran ({new Date(L.at).toUTCString()}). Markets move, so these are snapshots; the app re-checks live every time.</p>
          <div className="mt-2 flex flex-wrap gap-1.5"><Source kind="coingecko" /><Source kind="jupiter" /><Source kind="devnet" /></div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {liveChecks.map((s) => (
              <Card key={s.id} className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-[15px] font-semibold">{s.title}</p>
                  {s.data?.verdict === "refuse" ? <Pill tone="red"><Ban size={12} />Refused</Pill> : s.data?.verdict === "reduce" ? <Pill tone="amber"><Scissors size={12} />Reduced</Pill> : <Pill tone="green">Accepted</Pill>}
                </div>
                <p className="mt-2 text-[13.5px] leading-relaxed text-muted">{s.data?.reason}</p>
                {s.data?.route ? <p className="mt-2 text-[12px] text-faint">CoinGecko value ${s.data.referenceUsd} · Jupiter returns ${s.data.expectedUsdc} · {s.data.coinId ? `coin page: ${s.data.coinId}` : "no CoinGecko coin page (onchain price)"} · slot {s.data.slot}</p> : null}
              </Card>
            ))}
          </div>
        </section>

        <section className="mt-10">
          <h2 className="font-display text-[28px] font-semibold">More live checks</h2>
          <p className="mt-2 text-[14.5px] text-muted">Two weeks of ₦{checks.plan.weeklyNgn.toLocaleString()} each, checked {new Date(checks.at).toUTCString()}.</p>
          <ul className="mt-4 divide-y divide-line rounded-3xl border border-line bg-card px-5">
            {rows.map((r) => (
              <li key={r.token} className="flex items-center justify-between gap-3 py-3.5">
                <div className="min-w-0"><p className="text-[15px] font-semibold">{r.token} <span className="text-[12px] font-normal text-muted">{r.coinGeckoCoinId || r.token === "USDC" ? "" : "no coin page"}</span></p><p className="truncate text-[12.5px] text-muted">{r.reasons[0]}</p></div>
                {r.verdict === "refuse" ? <Pill tone="red">Refused</Pill> : r.verdict === "reduce" ? <Pill tone="amber">Reduced</Pill> : <Pill tone="green">{Math.max(0, r.marketCostPct).toFixed(2)}%</Pill>}
              </li>
            ))}
          </ul>
        </section>
      </main>
      <Footer />
    </>
  );
}
