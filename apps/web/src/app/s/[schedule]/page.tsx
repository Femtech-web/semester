"use client";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button, Card, Footer, Header, Pill, WalletChoice } from "@/components/ui";
import { api, explorer, short, useSigner } from "@/lib/client";
import { decodeMeta, money, planHash, symbolOf, usdc, type PlanMeta } from "@/lib/plan";

type Week = { index: number; startsAt: number; state: "paid" | "ready" | "prepaid" | "unfunded" | "missed"; funder: string | null };
type PlanData = {
  address: string; now: number;
  schedule: { recipient: string; amountPerPeriod: string; periods: number; periodSecs: number; startTs: number; planHash: string; vault: string; mint: string; totalFunded: string; totalReleased: string };
  weeks: Week[]; summary: { paid: string; readyNow: string; prepaidFuture: string; unfundedFuture: string; missed: string; weeksFunded: number };
  vaultBalance: string; rate: { rate: number } | null;
};
type CheckResult = {
  verdict: "accept" | "reduce" | "refuse"; weeks: number; wantedWeeks: number; inputAmount: string; guaranteedUsdc: string; expectedUsdc: string;
  referenceUsd: number; marketCostPct: number; reasons: string[]; remainingWeeks: number; market: { symbol: string | null; decimals: number; priceUsd: number | null; reserveUsd: number | null; volume24hUsd: number | null; lastTradeAt: number | null } | null;
  quote: { route: string; slot?: number } | null; checkedAt: number;
};

const ASSETS = [
  { symbol: "USDC", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", decimals: 6 },
  { symbol: "SOL", mint: "So11111111111111111111111111111111111111112", decimals: 9 },
  { symbol: "BONK", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", decimals: 5 },
  { symbol: "JUP", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", decimals: 6 },
  { symbol: "ANT", mint: "ANTBTZQ1EUuTxUs3tfeampxdqTWPHmwyJmcWj4xoAyNe", decimals: 6 },
];

const when = (ts: number, demo: boolean) => new Date(ts * 1000).toLocaleString(undefined, demo ? { hour: "2-digit", minute: "2-digit", second: "2-digit" } : { weekday: "short", day: "numeric", month: "short" });

export default function PlanPage({ params }: { params: Promise<{ schedule: string }> }) {
  const { schedule } = use(params);
  const meta = decodeMeta(useSearchParams().get("p"));
  const signer = useSigner();
  const [data, setData] = useState<PlanData | null>(null);
  const [error, setError] = useState("");
  const [verified, setVerified] = useState<boolean | null>(null);
  const [sheet, setSheet] = useState(false);
  const autoReleased = useRef(0);

  const load = useCallback(async () => {
    try { setData(await api<PlanData>(`/api/plan/${schedule}?c=${meta?.currency ?? "ngn"}`)); setError(""); }
    catch (e) { setError((e as Error).message); }
  }, [schedule, meta?.currency]);

  useEffect(() => { load(); const t = setInterval(load, 8000); return () => clearInterval(t); }, [load]);
  useEffect(() => {
    if (!meta || !data) return;
    planHash(meta).then((h) => setVerified(Buffer.from(h).toString("hex") === data.schedule.planHash));
  }, [meta, data]);

  const isStudent = !!signer.publicKey && data?.schedule.recipient === signer.publicKey.toBase58();
  const demo = (data?.schedule.periodSecs ?? 0) < 3600;
  const cur = meta?.currency ?? "usd";
  const rate = data?.rate?.rate ?? meta?.rate ?? 1;
  const weekly = data ? usdc(data.schedule.amountPerPeriod) : 0;
  const local = (u: number) => money(u * rate, cur);

  // the student's page doubles as a keeper: anything due is released as soon as it's seen
  useEffect(() => {
    if (!isStudent || !data || BigInt(data.summary.readyNow) === 0n || Date.now() - autoReleased.current < 20_000) return;
    autoReleased.current = Date.now();
    api("/api/release", { schedule }).then(load).catch(() => {});
  }, [isStudent, data, schedule, load]);

  if (error && !data) return (<><Header /><Card className="mt-6"><p className="text-[15px]">{error}</p></Card><Footer /></>);
  if (!data) return (<><Header /><p className="mt-10 text-center text-muted">Loading the plan from Solana…</p></>);

  const funded = data.weeks.filter((w) => w.funder).length;
  const open = data.weeks.filter((w) => w.state === "unfunded");
  const s = data.summary;

  return (
    <>
      <Header />
      <section className="rise">
        <p className="text-[14px] text-muted">{demo ? "Demo semester · each week lasts 2 minutes" : `${data.schedule.periods}-week semester`}</p>
        <h1 className="font-display text-[34px] font-semibold leading-tight">{meta?.name ? `${meta.name}'s semester` : "A semester"}</h1>
        <p className="mt-1 text-[16px] text-muted">
          {money(meta?.weeklyLocal ?? weekly * rate, cur)} a week, held as {weekly.toFixed(2)} USDC
        </p>
        <div className="mt-5">
          <div className="flex items-baseline justify-between text-[14px]"><span className="font-semibold">{funded} of {data.weeks.length} weeks prepaid</span><span className="text-muted">{open.length} open</span></div>
          <div className="mt-2 flex h-2.5 gap-0.5 overflow-hidden rounded-full">
            {data.weeks.map((w) => <span key={w.index} className={`flex-1 ${w.state === "paid" ? "bg-ink" : w.funder ? "bg-green" : w.state === "missed" ? "bg-red/40" : "bg-line"}`} />)}
          </div>
        </div>
      </section>

      {isStudent ? (
        <Card className="mt-6">
          <h2 className="font-display text-[20px] font-semibold">Your allowance</h2>
          <dl className="mt-3 grid grid-cols-2 gap-y-3 text-[14px]">
            <dt className="text-muted">Paid to you</dt><dd className="text-right font-medium">{usdc(s.paid).toFixed(2)} USDC</dd>
            <dt className="text-muted">Ready now</dt><dd className="text-right font-medium">{usdc(s.readyNow).toFixed(2)} USDC</dd>
            <dt className="text-muted">Prepaid, coming weekly</dt><dd className="text-right font-medium">{usdc(s.prepaidFuture).toFixed(2)} USDC</dd>
            <dt className="text-muted">Still open</dt><dd className="text-right font-medium text-amber">{open.length} weeks · ≈ {local(usdc(s.unfundedFuture))}</dd>
          </dl>
          <p className="mt-3 text-[13px] text-muted">USDC amounts are fixed. Local amounts are today&apos;s estimate at {money(rate, cur)} per USDC (CoinGecko) and will move with the exchange rate. Each week is paid to you automatically when it starts.</p>
          {BigInt(s.readyNow) > 0n ? <div className="mt-4"><Button onClick={() => api("/api/release", { schedule }).then(load)}>Receive {usdc(s.readyNow).toFixed(2)} USDC now</Button></div> : null}
          {open.length ? <div className="mt-3"><Button kind="quiet" onClick={() => navigator.share?.({ url: location.href, text: `Help with my semester: ${open.length} weeks still open` }) ?? navigator.clipboard.writeText(location.href)}>Share to fill {open.length} open weeks</Button></div> : null}
        </Card>
      ) : null}

      <section className="mt-6">
        <h2 className="text-[13px] font-semibold uppercase tracking-wide text-muted">Weeks</h2>
        <ul className="mt-2 divide-y divide-line rounded-2xl border border-line bg-card">
          {data.weeks.map((w) => {
            const mine = signer.publicKey && w.funder === signer.publicKey.toBase58();
            const pill = { paid: <Pill tone="ink">Paid</Pill>, ready: <Pill tone="green">Paying now</Pill>, prepaid: <Pill tone="green">Prepaid</Pill>, unfunded: <Pill tone="amber">Open</Pill>, missed: <Pill tone="red">Missed</Pill> }[w.state];
            return (
              <li key={w.index} className="flex items-center justify-between px-4 py-3">
                <div>
                  <p className="text-[15px] font-medium">Week {w.index + 1}</p>
                  <p className="text-[12px] text-muted">{when(w.startsAt, demo)}{w.funder ? ` · ${mine ? "you" : short(w.funder)}` : ""}</p>
                </div>
                {pill}
              </li>
            );
          })}
        </ul>
      </section>

      {open.length && !isStudent ? (
        <div className="sticky bottom-4 mt-6"><Button onClick={() => setSheet(true)}>Prepay a week for {meta?.name ?? "them"}</Button></div>
      ) : null}

      <Verify data={data} meta={meta} verified={verified} />
      <Footer />

      {sheet ? <SponsorSheet schedule={schedule} data={data} meta={meta} onClose={() => setSheet(false)} onDone={load} /> : null}
    </>
  );
}

function SponsorSheet({ schedule, data, meta, onClose, onDone }: { schedule: string; data: PlanData; meta: PlanMeta | null; onClose: () => void; onDone: () => void }) {
  const signer = useSigner();
  const openWeeks = data.weeks.filter((w) => w.state === "unfunded");
  const first = openWeeks[0]?.index ?? 0;
  let run = 0;
  while (data.weeks[first + run]?.state === "unfunded") run++;
  const [count, setCount] = useState(Math.min(2, run));
  const [asset, setAsset] = useState(ASSETS[0]);
  const [custom, setCustom] = useState("");
  const [check, setCheck] = useState<CheckResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const mint = custom.trim() || asset.mint;
  const weekly = usdc(data.schedule.amountPerPeriod);
  const cur = meta?.currency ?? "usd";
  const rate = data.rate?.rate ?? meta?.rate ?? 1;

  const runCheck = useCallback(async () => {
    setBusy(true); setErr(""); setCheck(null);
    try { setCheck(await api<CheckResult>("/api/check", { schedule, mint, firstPeriod: first, weeks: count })); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }, [schedule, mint, first, count]);

  useEffect(() => { setCheck(null); }, [mint, count]);

  async function confirm() {
    if (!signer.publicKey) return;
    setBusy(true); setErr("");
    try {
      const built = await api<{ tx: string }>("/api/sponsor", { schedule, funder: signer.publicKey.toBase58(), mint, firstPeriod: first, weeks: count });
      const r = await signer.run(built);
      setDone(r.sig); onDone();
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }

  const symbol = custom ? (check?.market?.symbol ?? "tokens") : asset.symbol;
  const decimals = check?.market?.decimals ?? asset.decimals;

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/40" onClick={onClose}>
      <div className="rise max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-paper px-5 pb-8 pt-5" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-line" />
        {done ? (
          <div className="space-y-4 text-center">
            <h3 className="font-display text-[26px] font-semibold">Thank you.</h3>
            <p className="text-[15px] text-muted">{check?.weeks ?? count} week{(check?.weeks ?? count) > 1 ? "s" : ""} of {meta?.name ? `${meta.name}'s` : "their"} semester {(check?.weeks ?? count) > 1 ? "are" : "is"} now prepaid. Nobody can take them back, and they can only be paid to {meta?.name ?? "the student"}.</p>
            <a className="block text-[14px] underline underline-offset-4" href={explorer(done)} target="_blank" rel="noreferrer">View the transaction</a>
            <Button onClick={onClose}>Done</Button>
          </div>
        ) : (
          <div className="space-y-5">
            <div>
              <h3 className="font-display text-[24px] font-semibold">Prepay {meta?.name ? `${meta.name}'s` : "their"} weeks</h3>
              <p className="text-[14px] text-muted">Starting with week {first + 1}. One week is {money((meta?.weeklyLocal ?? weekly * rate), cur)} ({weekly.toFixed(2)} USDC).</p>
            </div>
            <div className="flex items-center gap-3">
              <button className="h-11 w-11 rounded-xl border border-line bg-card text-[20px]" onClick={() => setCount(Math.max(1, count - 1))}>−</button>
              <span className="w-24 text-center text-[17px] font-semibold">{count} week{count > 1 ? "s" : ""}</span>
              <button className="h-11 w-11 rounded-xl border border-line bg-card text-[20px]" onClick={() => setCount(Math.min(run, count + 1))}>+</button>
              <span className="text-[14px] text-muted">{(weekly * count).toFixed(2)} USDC</span>
            </div>
            <div>
              <p className="text-[14px] font-medium">Pay with</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {ASSETS.map((a) => (
                  <button key={a.mint} onClick={() => { setAsset(a); setCustom(""); }} className={`h-10 rounded-full border px-4 text-[14px] ${!custom && asset.mint === a.mint ? "border-ink bg-ink text-paper" : "border-line bg-card"}`}>{a.symbol}</button>
                ))}
              </div>
              <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Or paste any Solana token address" className="mt-2 h-11 w-full rounded-xl border border-line bg-card px-3 font-mono text-[12px] outline-none focus:border-ink" />
            </div>

            {!check ? <Button onClick={runCheck} disabled={busy}>{busy ? "Checking the market…" : "Check this contribution"}</Button> : (
              <Card className={check.verdict === "refuse" ? "border-red/30" : ""}>
                <div className="flex items-center justify-between">
                  <span className="text-[15px] font-semibold">{check.verdict === "refuse" ? "Can't accept this" : `Covers ${check.weeks} full week${check.weeks > 1 ? "s" : ""}`}</span>
                  <Pill tone={check.verdict === "refuse" ? "red" : check.verdict === "reduce" ? "amber" : "green"}>{check.verdict === "accept" ? "Accepted" : check.verdict === "reduce" ? "Reduced" : "Refused"}</Pill>
                </div>
                {check.reasons.map((r) => <p key={r} className="mt-2 text-[14px] leading-relaxed text-muted">{r}</p>)}
                {check.quote || check.verdict !== "refuse" ? (
                  <dl className="mt-3 grid grid-cols-2 gap-y-1.5 text-[13px]">
                    {mint !== ASSETS[0].mint ? <><dt className="text-muted">You give</dt><dd className="text-right">{(Number(check.inputAmount) / 10 ** decimals).toLocaleString(undefined, { maximumFractionDigits: 6 })} {symbol}</dd></> : null}
                    <dt className="text-muted">CoinGecko value</dt><dd className="text-right">${check.referenceUsd.toFixed(2)}</dd>
                    <dt className="text-muted">Selling it returns</dt><dd className="text-right">${usdc(check.expectedUsdc).toFixed(2)}</dd>
                    <dt className="text-muted">Guaranteed at least</dt><dd className="text-right">${usdc(check.guaranteedUsdc).toFixed(2)}</dd>
                    <dt className="text-muted">Market cost</dt><dd className="text-right">{check.marketCostPct < 0 ? "none (selling returns more)" : `${check.marketCostPct.toFixed(2)}% (limit 2%)`}</dd>
                    {check.market?.lastTradeAt ? <><dt className="text-muted">Last trade</dt><dd className="text-right">{Math.max(1, Math.round((check.checkedAt - check.market.lastTradeAt) / 60))} min ago</dd></> : null}
                    {check.quote ? <><dt className="text-muted">Route</dt><dd className="text-right">{check.quote.route}</dd></> : null}
                  </dl>
                ) : null}
              </Card>
            )}

            {check && check.verdict !== "refuse" ? (
              <div className="space-y-3">
                <WalletChoice purpose="Sign once to prepay. You don't need SOL." />
                {signer.publicKey ? <Button onClick={confirm} disabled={busy}>{busy ? "Prepaying…" : `Prepay ${check.weeks} week${check.weeks > 1 ? "s" : ""}`}</Button> : null}
                <p className="text-[12px] leading-relaxed text-faint">On devnet Jupiter can&apos;t swap, so this settles in test dollars: exactly the {check.weeks} week{check.weeks > 1 ? "s" : ""} the live mainnet check approved. On mainnet the swap and the prepayment are one transaction.</p>
              </div>
            ) : null}
            {check?.verdict === "refuse" ? <Button kind="quiet" onClick={() => { setAsset(ASSETS[0]); setCustom(""); }}>Try another asset</Button> : null}
            {err ? <p className="text-[14px] text-red">{err}</p> : null}
          </div>
        )}
      </div>
    </div>
  );
}

function Verify({ data, meta, verified }: { data: PlanData; meta: PlanMeta | null; verified: boolean | null }) {
  const held = usdc(data.vaultBalance);
  const owed = usdc(data.schedule.totalFunded) - usdc(data.schedule.totalReleased);
  return (
    <details className="mt-8 rounded-2xl border border-line bg-card p-5 text-[14px]">
      <summary className="cursor-pointer font-medium">Check it yourself on Solana</summary>
      <ul className="mt-3 space-y-2 text-muted">
        <li>Plan account: <a className="font-mono text-ink underline" href={explorer(data.address, "address")} target="_blank" rel="noreferrer">{short(data.address)}</a></li>
        <li>Vault holds {held.toFixed(2)} USDC; prepaid weeks not yet paid out add up to {owed.toFixed(2)} USDC {Math.abs(held - owed) < 0.000001 ? "✓" : ""}</li>
        <li>Paid only to <span className="font-mono text-ink">{short(data.schedule.recipient)}</span>, enforced by the program</li>
        <li>{meta ? (verified ? "The name and amounts in this link match the hash stored on chain ✓" : verified === false ? "Warning: this link's details don't match the plan on chain" : "Checking the link's details…") : "This link has no plan details"}</li>
        <li>Program: <a className="font-mono text-ink underline" href={explorer("CrrpK5kqadSLkCbfasPjDAJfxFi4qvusedyLJd1hk63v", "address")} target="_blank" rel="noreferrer">Allot</a> (devnet, not audited)</li>
      </ul>
    </details>
  );
}
