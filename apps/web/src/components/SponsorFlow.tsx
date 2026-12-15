"use client";
import { useCallback, useEffect, useState } from "react";
import { X, ArrowLeft, CheckCircle2, Ban, AlertTriangle, ExternalLink, Scissors } from "lucide-react";
import { Button, Pill, Source, WalletChoice } from "@/components/ui";
import { api, explorer, useSigner } from "@/lib/client";
import { money, usdc, type PlanMeta } from "@/lib/plan";
import type { PlanData } from "@/lib/planData";

type Check = {
  verdict: "accept" | "reduce" | "refuse"; weeks: number; wantedWeeks: number; inputAmount: string; guaranteedUsdc: string; expectedUsdc: string;
  referenceUsd: number; marketCostPct: number; reasons: string[]; remainingWeeks: number;
  market: { symbol: string | null; decimals: number; coinId: string | null; priceUsd: number | null; reserveUsd: number | null; lastTradeAt: number | null } | null;
  quote: { route: string; slot?: number } | null; checkedAt: number;
};
type Settled = { firstPeriod: number; weeks: number; amount: string; marketCostPct: number; route: string | null; slot: number | null };

export const ASSETS = [
  { symbol: "USDC", name: "USD Coin", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", decimals: 6 },
  { symbol: "SOL", name: "Solana", mint: "So11111111111111111111111111111111111111112", decimals: 9 },
  { symbol: "BONK", name: "Bonk", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", decimals: 5 },
  { symbol: "JUP", name: "Jupiter", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", decimals: 6 },
  { symbol: "ANT", name: "ANT · long tail, no CoinGecko coin page", mint: "ANTBTZQ1EUuTxUs3tfeampxdqTWPHmwyJmcWj4xoAyNe", decimals: 6 },
];

export function SponsorFlow({ schedule, plan, meta, p, startWeek, onClose, onDone }: { schedule: string; plan: PlanData; meta: PlanMeta; p: string; startWeek: number; onClose: () => void; onDone: () => void }) {
  const signer = useSigner();
  let run = 0;
  while (plan.weeks[startWeek + run]?.state === "unfunded") run++;
  const [count, setCount] = useState(Math.min(2, Math.max(1, run)));
  const [asset, setAsset] = useState(ASSETS[0]);
  const [custom, setCustom] = useState("");
  const [check, setCheck] = useState<Check | null>(null);
  const [moved, setMoved] = useState<Check | null>(null);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<{ sig: string; settled: Settled } | null>(null);
  const [err, setErr] = useState("");
  const mint = custom.trim() || asset.mint;
  const weekly = usdc(plan.schedule.amountPerPeriod);
  const isUsdc = mint === ASSETS[0].mint;

  useEffect(() => { setCheck(null); setMoved(null); setErr(""); }, [mint, count]);

  const runCheck = useCallback(async () => {
    setBusy(true); setErr("");
    try { setCheck(await api<Check>("/api/check", { schedule, mint, firstPeriod: startWeek, weeks: count, p })); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }, [schedule, mint, startWeek, count, p]);

  async function confirm(expectWeeks: number) {
    if (!signer.publicKey) return;
    setBusy(true); setErr("");
    try {
      const built = await api<{ tx: string; settled: Settled }>("/api/sponsor", { schedule, funder: signer.publicKey.toBase58(), mint, firstPeriod: startWeek, weeks: count, expectWeeks, p });
      const r = await signer.run(built);
      setReceipt({ sig: r.sig, settled: built.settled });
      onDone();
    } catch (e) {
      const d = (e as { data?: { changed?: boolean; check?: Check } }).data;
      if (d?.changed && d.check) { setMoved(d.check); setCheck(null); }
      setErr((e as Error).message);
    } finally { setBusy(false); }
  }

  const shown = moved ?? check;
  const symbol = custom ? (shown?.market?.symbol ?? "tokens") : asset.symbol;
  const decimals = shown?.market?.decimals ?? asset.decimals;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45 backdrop-blur-[2px] sm:items-center sm:p-6" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Prepay weeks" className="rise max-h-[94dvh] w-full max-w-lg overflow-y-auto rounded-t-[28px] bg-paper px-5 pb-8 pt-5 sm:rounded-[28px] sm:px-7" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-medium text-muted">{receipt ? "Done" : `Prepay ${meta.name}'s weeks`}</span>
          <button aria-label="Close" onClick={onClose} className="rounded-full p-2 text-muted hover:bg-cream"><X size={18} /></button>
        </div>

        {receipt ? (
          <div className="mt-4 text-center">
            <CheckCircle2 size={44} className="mx-auto text-green" />
            <h3 className="mt-3 font-display text-[30px] font-semibold">Thank you.</h3>
            <p className="mx-auto mt-2 max-w-sm text-[15px] leading-relaxed text-muted">
              Week{receipt.settled.weeks > 1 ? `s ${receipt.settled.firstPeriod + 1}–${receipt.settled.firstPeriod + receipt.settled.weeks}` : ` ${receipt.settled.firstPeriod + 1}`} of {meta.name}&apos;s semester {receipt.settled.weeks > 1 ? "are" : "is"} prepaid. {receipt.settled.weeks > 1 ? "They are" : "It is"} committed to {meta.name}, who is the only one the escrow can pay.
            </p>
            <dl className="mx-auto mt-6 max-w-sm space-y-2 rounded-2xl border border-line bg-card p-4 text-left text-[14px]">
              <div className="flex justify-between"><dt className="text-muted">Settled</dt><dd className="font-semibold tabular">{usdc(receipt.settled.amount).toFixed(2)} test USDC</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Weeks</dt><dd className="font-semibold">{receipt.settled.weeks}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Worth today</dt><dd className="tabular">≈ {money(usdc(receipt.settled.amount) * (plan.rate?.rate ?? meta.rate), meta.currency)}</dd></div>
              {receipt.settled.route ? <div className="flex justify-between gap-3"><dt className="text-muted">Priced by</dt><dd className="text-right">Jupiter quote via {receipt.settled.route}{receipt.settled.slot ? `, slot ${receipt.settled.slot}` : ""}</dd></div> : null}
            </dl>
            <div className="mt-3 flex flex-wrap justify-center gap-2"><Source kind="devnet" />{receipt.settled.route ? <Source kind="jupiter" /> : null}</div>
            <a className="mt-5 inline-flex items-center gap-1.5 text-[14px] font-medium text-forest underline underline-offset-4" href={explorer(receipt.sig)} target="_blank" rel="noreferrer">View the devnet transaction <ExternalLink size={14} /></a>
            <div className="mt-6"><Button onClick={onClose} className="w-full">Done</Button></div>
          </div>
        ) : (
          <div className="mt-2 space-y-6">
            <div>
              <h3 className="font-display text-[28px] font-semibold leading-tight">How many weeks?</h3>
              <p className="mt-1 text-[14px] text-muted">Starting with week {startWeek + 1}. One week is {money(meta.weeklyLocal, meta.currency)}, held as {weekly.toFixed(2)} USDC.</p>
              <div className="mt-4 flex items-center gap-3">
                <button aria-label="Fewer weeks" className="h-11 w-11 rounded-2xl border border-line bg-card text-[20px] disabled:opacity-40" disabled={count <= 1} onClick={() => setCount(count - 1)}>−</button>
                <span className="min-w-24 text-center text-[18px] font-semibold">{count} week{count > 1 ? "s" : ""}</span>
                <button aria-label="More weeks" className="h-11 w-11 rounded-2xl border border-line bg-card text-[20px] disabled:opacity-40" disabled={count >= Math.min(run, 8)} onClick={() => setCount(count + 1)}>+</button>
                <span className="ml-auto text-right text-[14px] tabular text-muted">{(weekly * count).toFixed(2)} USDC<br /><span className="text-[12px]">≈ {money(weekly * count * (plan.rate?.rate ?? meta.rate), meta.currency)}</span></span>
              </div>
            </div>

            <div>
              <p className="text-[14px] font-semibold">Pay with what you hold</p>
              <div className="mt-2 grid gap-2">
                {ASSETS.map((a) => (
                  <button key={a.mint} onClick={() => { setAsset(a); setCustom(""); }} className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-left ${!custom && asset.mint === a.mint ? "border-forest bg-mint-2" : "border-line bg-card hover:border-faint"}`}>
                    <span><span className="text-[15px] font-semibold">{a.symbol}</span> <span className="text-[13px] text-muted">{a.name}</span></span>
                    <span className={`h-4 w-4 rounded-full border-2 ${!custom && asset.mint === a.mint ? "border-forest bg-forest" : "border-line"}`} />
                  </button>
                ))}
              </div>
              <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Or paste any Solana token address" aria-label="Token address" className="mt-2 h-12 w-full rounded-2xl border border-line bg-card px-4 font-mono text-[12.5px] outline-none focus:border-forest" />
            </div>

            {!shown ? <Button onClick={runCheck} disabled={busy} className="w-full">{busy ? "Checking the live market…" : isUsdc ? "Continue" : "Check this contribution"}</Button> : (
              <div className={`rounded-3xl border bg-card p-5 ${shown.verdict === "refuse" ? "border-red/30" : moved ? "border-amber/40" : "border-line"}`}>
                {moved ? <p className="mb-3 flex items-center gap-2 rounded-xl bg-amber-soft px-3 py-2 text-[13px] font-medium text-amber"><AlertTriangle size={15} />The market moved since you checked. Review the new numbers.</p> : null}
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[17px] font-semibold">{shown.verdict === "refuse" ? "Can't accept this" : `Covers ${shown.weeks} full week${shown.weeks > 1 ? "s" : ""}`}</span>
                  {shown.verdict === "accept" ? <Pill tone="green"><CheckCircle2 size={12} />Accepted</Pill> : shown.verdict === "reduce" ? <Pill tone="amber"><Scissors size={12} />Reduced</Pill> : <Pill tone="red"><Ban size={12} />Refused</Pill>}
                </div>
                {shown.reasons.map((r) => <p key={r} className="mt-2 text-[14px] leading-relaxed text-muted">{r}</p>)}
                {!isUsdc && (shown.quote || shown.verdict !== "refuse") ? (
                  <dl className="mt-4 grid grid-cols-2 gap-y-2 border-t border-line pt-4 text-[13.5px]">
                    <dt className="text-muted">You give</dt><dd className="text-right tabular">{(Number(shown.inputAmount) / 10 ** decimals).toLocaleString(undefined, { maximumFractionDigits: 4 })} {symbol}</dd>
                    <dt className="text-muted">CoinGecko value</dt><dd className="text-right tabular">${shown.referenceUsd.toFixed(2)}</dd>
                    <dt className="text-muted">Selling it returns</dt><dd className="text-right tabular">${usdc(shown.expectedUsdc).toFixed(2)}</dd>
                    <dt className="text-muted">Guaranteed at least</dt><dd className="text-right tabular">${usdc(shown.guaranteedUsdc).toFixed(2)}</dd>
                    <dt className="text-muted">Market cost</dt><dd className="text-right tabular">{shown.marketCostPct <= 0 ? "none" : `${shown.marketCostPct.toFixed(2)}%`} <span className="text-faint">(limit 2%)</span></dd>
                    {shown.market && !shown.market.coinId ? <><dt className="text-muted">Priced from</dt><dd className="text-right">onchain pools (no coin page)</dd></> : null}
                    {shown.market?.lastTradeAt ? <><dt className="text-muted">Last trade</dt><dd className="text-right">{Math.max(1, Math.round((shown.checkedAt - shown.market.lastTradeAt) / 60))} min ago</dd></> : null}
                  </dl>
                ) : null}
                <div className="mt-4 flex flex-wrap gap-1.5">{!isUsdc ? <><Source kind="coingecko" /><Source kind="jupiter" /></> : null}<Source kind="devnet" /></div>
              </div>
            )}

            {shown && shown.verdict !== "refuse" ? (
              <div className="space-y-3">
                <WalletChoice purpose="Sign once to prepay. You don't need SOL." />
                {signer.publicKey ? <Button onClick={() => confirm(shown.weeks)} disabled={busy} className="w-full">{busy ? "Prepaying…" : moved ? `Approve ${shown.weeks} week${shown.weeks > 1 ? "s" : ""} instead` : `Prepay ${shown.weeks} week${shown.weeks > 1 ? "s" : ""}`}</Button> : null}
                <p className="text-[12px] leading-relaxed text-faint">Devnet has no Jupiter liquidity, so this settles in test USDC: exactly the weeks above, an amount the live quote guarantees. On mainnet the swap and the prepayment are one transaction; that path has been simulated, not executed.</p>
              </div>
            ) : null}
            {shown?.verdict === "refuse" ? <Button kind="quiet" className="w-full" onClick={() => { setAsset(ASSETS[0]); setCustom(""); }}><ArrowLeft size={16} />Choose another asset</Button> : null}
            {err && !moved ? <p className="rounded-xl bg-red-soft px-3 py-2 text-[14px] text-red">{err}</p> : null}
          </div>
        )}
      </div>
    </div>
  );
}
