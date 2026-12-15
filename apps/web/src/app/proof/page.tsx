import { Card, Footer, Header, Pill } from "@/components/ui";
import checks from "@/data/contribution-checks.json";
import run from "@/data/devnet-run.json";

type Row = { token: string; mint: string; coinGeckoCoinId: string | null; verdict: string; weeksFunded: number; wanted: number; marketCostPct: number; referenceUsd: number; expectedUsdc: number; reserveUsd: number | null; volume24hUsd: number | null; lastTradeMinutesAgo: number | null; route: string | null; quoteSlot: number | null; reasons: string[] };
type Step = { title: string; detail: string; sig?: string; ok: boolean; expectedFailure?: boolean; kind: "real" | "refusal" | "check" };

const tx = (s: string) => `https://explorer.solana.com/tx/${s}?cluster=devnet`;
const usd0 = (n: number | null) => (n === null ? "–" : `$${Math.round(n).toLocaleString("en-US")}`);

export default function Proof() {
  const rows = checks.rows as unknown as Row[];
  const steps = (run.steps ?? []) as Step[];
  return (
    <>
      <Header right={<a href="/" className="hover:text-ink">Home</a>} />
      <h1 className="font-display text-[32px] font-semibold leading-tight">Proof</h1>
      <p className="mt-2 text-[15px] leading-relaxed text-muted">Everything below can be checked without a wallet. Transactions are real devnet transactions. Market checks use live mainnet data from CoinGecko and live Jupiter quotes; no mainnet funds moved.</p>

      <section className="mt-8">
        <h2 className="font-display text-[22px] font-semibold">One semester, start to finish</h2>
        {steps.length ? (
          <ol className="mt-3 space-y-3">
            {steps.map((s, i) => (
              <li key={i} className="rounded-2xl border border-line bg-card p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-[15px] font-medium">{s.title}</p>
                  {s.kind === "refusal" ? <Pill tone="red">Refused</Pill> : s.kind === "check" ? <Pill tone="amber">Live check</Pill> : <Pill tone="green">Done</Pill>}
                </div>
                <p className="mt-1 text-[13px] leading-relaxed text-muted">{s.detail}</p>
                {s.sig ? <a className="mt-2 inline-block font-mono text-[12px] underline" href={tx(s.sig)} target="_blank" rel="noreferrer">{s.sig.slice(0, 20)}…</a> : null}
              </li>
            ))}
          </ol>
        ) : <p className="mt-2 text-[14px] text-muted">The recorded run appears here after `make evidence`.</p>}
      </section>

      <section className="mt-10">
        <h2 className="font-display text-[22px] font-semibold">Live contribution checks</h2>
        <p className="mt-1 text-[14px] text-muted">Two weeks of ₦{checks.plan.weeklyNgn.toLocaleString()} ({checks.plan.weeklyUsdc.toFixed(2)} USDC each) at ₦{checks.plan.usdcInNgn} per USDC, checked {new Date(checks.at).toUTCString()}. Limit: {checks.rule.maxMarketCostPct}% market cost, a trade in the last {checks.rule.maxTradeAgeHours} hours.</p>
        <div className="mt-3 space-y-2">
          {rows.map((r) => (
            <Card key={r.mint} className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-[15px] font-semibold">{r.token}{r.coinGeckoCoinId ? "" : <span className="ml-2 text-[12px] font-normal text-muted">no CoinGecko coin page</span>}</span>
                <Pill tone={r.verdict === "refuse" ? "red" : r.verdict === "reduce" ? "amber" : "green"}>{r.verdict === "refuse" ? "Refused" : r.verdict === "reduce" ? "Reduced" : "Accepted"}</Pill>
              </div>
              <p className="mt-1 text-[13px] leading-relaxed text-muted">{r.reasons[0]}</p>
              {r.token !== "USDC" ? <p className="mt-1 text-[12px] text-faint">Reserves {usd0(r.reserveUsd)} · 24h volume {usd0(r.volume24hUsd)} · last trade {r.lastTradeMinutesAgo ?? "–"} min ago{r.route ? ` · ${r.route}` : ""}</p> : null}
            </Card>
          ))}
        </div>
      </section>
      <Footer />
    </>
  );
}
