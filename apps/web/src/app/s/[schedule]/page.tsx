"use client";
import { use, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Clock3, ShieldCheck, Lock, UserCheck, Share2, ShieldAlert, ChevronDown, ExternalLink, Bot, Wallet, ArrowRight } from "lucide-react";
import { Button, Card, Footer, Header, Pill, Source } from "@/components/ui";
import { Avatar, WeekGrid, untilText, useNow } from "@/components/WeekGrid";
import { SponsorFlow } from "@/components/SponsorFlow";
import { api, explorer, short, useSigner } from "@/lib/client";
import { decodeMeta, money, planHash, usdc } from "@/lib/plan";
import type { PlanData } from "@/lib/planData";

const PROGRAM = "CrrpK5kqadSLkCbfasPjDAJfxFi4qvusedyLJd1hk63v";

export default function PlanPage({ params }: { params: Promise<{ schedule: string }> }) {
  const { schedule } = use(params);
  const p = useSearchParams().get("p") ?? "";
  const meta = decodeMeta(p);
  const signer = useSigner();
  const now = useNow();
  const [plan, setPlan] = useState<PlanData | null>(null);
  const [error, setError] = useState("");
  const [verified, setVerified] = useState<boolean | null>(null);
  const [sponsorFrom, setSponsorFrom] = useState<number | null>(null);
  const [releasing, setReleasing] = useState(false);
  const [releaseMsg, setReleaseMsg] = useState("");

  const load = useCallback(async () => {
    try { setPlan(await api<PlanData>(`/api/plan/${schedule}?c=${meta?.currency ?? "ngn"}`)); setError(""); }
    catch (e) { setError((e as Error).message); }
  }, [schedule, meta?.currency]);
  useEffect(() => { load(); const t = setInterval(load, 10_000); return () => clearInterval(t); }, [load]);
  useEffect(() => {
    if (!plan) return;
    if (!meta) { setVerified(false); return; }
    planHash(meta).then((h) => setVerified(Buffer.from(h).toString("hex") === plan.schedule.planHash));
  }, [meta, plan]);

  if (error && !plan) return (<><Header /><main className="mx-auto w-full max-w-6xl px-4 sm:px-6"><Card className="mt-6"><p className="text-[16px] font-semibold">This plan couldn&apos;t be loaded.</p><p className="mt-1 text-[14px] text-muted">{error}</p><button onClick={load} className="mt-4 rounded-full bg-forest px-5 py-2.5 text-[14px] font-semibold text-white">Try again</button></Card></main><Footer /></>);
  if (!plan) return (<><Header /><p className="mt-24 text-center text-muted">Reading the plan from Solana…</p></>);

  const me = signer.publicKey?.toBase58();
  const isStudent = me === plan.schedule.recipient;
  const rate = plan.rate?.rate ?? meta?.rate ?? 1;
  const cur = meta?.currency ?? "usd";
  const weekly = usdc(plan.schedule.amountPerPeriod);
  const local = (u: number) => money(u * rate, cur);
  const funded = plan.weeks.filter((w) => w.funder).length;
  const open = plan.weeks.filter((w) => w.state === "unfunded");
  const firstOpen = open[0]?.index ?? null;
  const next = plan.weeks.find((w) => w.startsAt > now && w.funder);
  const due = plan.weeks.filter((w) => w.state === "ready").length;
  const sponsors = [...new Set(plan.weeks.map((w) => w.funder).filter(Boolean))] as string[];
  const demo = plan.schedule.periodSecs < 3600;
  const blocked = verified === false;
  const name = blocked ? "This plan" : meta?.name ?? "A student";
  const s = plan.summary;

  async function releaseNow() {
    setReleasing(true); setReleaseMsg("");
    try { const r = await api<{ sig: string }>("/api/release", { schedule }); setReleaseMsg(`Released. ${explorer(r.sig)}`); load(); }
    catch (e) { setReleaseMsg((e as Error).message); }
    finally { setReleasing(false); }
  }

  return (
    <>
      <Header />
      <main className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        {blocked ? (
          <div role="alert" className="mb-6 flex items-start gap-3 rounded-3xl border border-red/30 bg-red-soft p-5 text-red">
            <ShieldAlert size={22} className="mt-0.5 shrink-0" />
            <div>
              <p className="text-[16px] font-semibold">This link has been changed. Sponsorship is blocked.</p>
              <p className="mt-1 text-[14px] leading-relaxed">The name or amounts in this link don&apos;t match what the student stored on Solana when they created the plan. Ask them for their original link. The server refuses sponsorships through altered links too.</p>
            </div>
          </div>
        ) : null}

        <div className="grid gap-8 lg:grid-cols-[0.95fr_1.05fr] lg:gap-12">
          <section className="rise lg:sticky lg:top-6 lg:self-start">
            <p className="flex items-center gap-2 text-[13px] font-medium text-muted">{demo ? <Pill tone="amber">Demo · 2-minute weeks</Pill> : <Pill tone="faint">{plan.schedule.periods}-week semester</Pill>}{verified ? <span className="flex items-center gap-1 text-forest"><ShieldCheck size={14} />Details verified on Solana</span> : null}</p>
            <h1 className="mt-4 font-display text-[40px] font-semibold leading-[1.02] tracking-tight sm:text-[54px]">{name}&apos;s semester</h1>
            <p className="mt-3 text-[17px] text-muted">{meta && !blocked ? money(meta.weeklyLocal, cur) : local(weekly)} a week, held as {weekly.toFixed(2)} USDC.</p>

            <div className="mt-7 grid grid-cols-3 gap-3">
              <div className="rounded-2xl border border-line bg-card p-4"><p className="font-display text-[30px] font-semibold leading-none tabular text-forest">{funded}<span className="text-[16px] text-faint">/{plan.weeks.length}</span></p><p className="mt-1.5 text-[12.5px] text-muted">weeks prepaid</p></div>
              <div className="rounded-2xl border border-line bg-card p-4"><p className="font-display text-[30px] font-semibold leading-none tabular">{open.length}</p><p className="mt-1.5 text-[12.5px] text-muted">weeks still open</p></div>
              <div className="rounded-2xl border border-line bg-card p-4"><p className="text-[18px] font-semibold leading-tight tabular">{next ? untilText(next.startsAt - now) : "–"}</p><p className="mt-1.5 flex items-center gap-1 text-[12.5px] text-muted"><Clock3 size={12} />next allowance</p></div>
            </div>
            <p className="mt-3 text-[13px] text-muted">≈ {local(usdc(BigInt(s.prepaidFuture) + BigInt(s.readyNow) + BigInt(s.paid)))} prepaid so far at today&apos;s rate · {local(usdc(s.unfundedFuture))} still needed</p>

            {isStudent ? (
              <Card className="mt-6">
                <div className="flex items-center justify-between"><h2 className="text-[18px] font-semibold">Your allowance</h2><Pill tone="green"><UserCheck size={12} />You</Pill></div>
                <dl className="mt-4 space-y-2.5 text-[14.5px]">
                  {[["Paid to you", s.paid], ["Due now", s.readyNow], ["Prepaid, arriving weekly", s.prepaidFuture]].map(([l, v]) => (
                    <div key={l} className="flex justify-between"><dt className="text-muted">{l}</dt><dd className="font-semibold tabular">{usdc(v).toFixed(2)} USDC <span className="font-normal text-faint">≈ {local(usdc(v))}</span></dd></div>
                  ))}
                  <div className="flex justify-between"><dt className="text-muted">Still open</dt><dd className="font-semibold text-amber">{open.length} weeks · ≈ {local(usdc(s.unfundedFuture))}</dd></div>
                </dl>
                <p className="mt-4 flex gap-2 rounded-2xl bg-mint-2 p-3 text-[13px] leading-relaxed text-forest"><Bot size={16} className="mt-0.5 shrink-0" />A keeper pays each week when it starts. You don&apos;t need this page open, and you never need SOL.</p>
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  <Button kind="quiet" onClick={() => navigator.share ? navigator.share({ url: location.href, title: "My semester", text: `${open.length} weeks of my semester are still open` }) : navigator.clipboard.writeText(location.href)}><Share2 size={16} />Share my link</Button>
                  <Button kind="quiet" href="#cash-out"><Wallet size={16} />Cash out</Button>
                </div>
              </Card>
            ) : null}

            {!isStudent && firstOpen !== null && !blocked ? (
              <div className="mt-6 space-y-3">
                <Button onClick={() => setSponsorFrom(firstOpen)} className="w-full sm:w-auto">Prepay a week for {meta?.name ?? "them"} <ArrowRight size={17} /></Button>
                <p className="text-[13px] text-muted">Or tap any open week in the calendar.</p>
              </div>
            ) : null}
            {!isStudent && firstOpen === null && !blocked ? <p className="mt-6 rounded-2xl bg-mint-2 p-4 text-[14px] text-forest">Every remaining week is prepaid. Thank you to everyone who helped.</p> : null}

            {sponsors.length ? (
              <div className="mt-7">
                <p className="text-[13px] font-semibold uppercase tracking-wider text-faint">Prepaid by</p>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {sponsors.map((a) => (
                    <li key={a} className="flex items-center gap-2 rounded-full border border-line bg-card py-1 pl-1 pr-3 text-[13px]"><Avatar addr={a} label={a === me ? "You" : undefined} />{a === me ? "You" : short(a)} · {plan.weeks.filter((w) => w.funder === a).length} wk</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>

          <section className="rise [animation-delay:100ms]">
            <Card className="p-4 sm:p-6">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-[16px] font-semibold">The semester, week by week</h2>
                {due && !isStudent ? <Pill tone="green">{due} due</Pill> : null}
              </div>
              <WeekGrid weeks={plan.weeks} periodSecs={plan.schedule.periodSecs} you={me} onOpenWeek={!isStudent && !blocked ? (i) => setSponsorFrom(i) : undefined} />
            </Card>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {[[Lock, "Committed once confirmed", "A confirmed week is held for the student. No sponsor can withdraw it."], [UserCheck, "Only paid to the student", "The program rejects any other destination."], [Bot, "Arrives on its own", "A keeper releases each week; anyone can, too."]].map(([Icon, t, d]) => {
                const I = Icon as typeof Lock;
                return <div key={t as string} className="rounded-2xl border border-line bg-card p-4"><I size={18} className="text-forest" /><p className="mt-2 text-[14px] font-semibold">{t as string}</p><p className="mt-1 text-[12.5px] leading-snug text-muted">{d as string}</p></div>;
              })}
            </div>

            {due ? (
              <div className="mt-4 rounded-2xl border border-line bg-card p-4 text-[13.5px]">
                <p className="text-muted">{due} week{due > 1 ? "s are" : " is"} due and waiting for the keeper. Anyone can release {due > 1 ? "them" : "it"} now; the money can only go to the student.</p>
                <button onClick={releaseNow} disabled={releasing} className="mt-2 font-semibold text-forest underline underline-offset-4">{releasing ? "Releasing…" : "Release due weeks now"}</button>
                {releaseMsg ? <p className="mt-2 break-all text-[12px] text-muted">{releaseMsg}</p> : null}
              </div>
            ) : null}

            <Disclosure title="How contributions are checked">
              <p>Before a token is accepted, the server reads its live price, reserves and last trade from CoinGecko (onchain data for tokens without a coin page), and asks Jupiter what selling the exact amount would return on mainnet. If more than 2% would be lost, it offers fewer weeks or refuses. Weeks are counted from the quote&apos;s guaranteed minimum.</p>
              <div className="mt-3 flex flex-wrap gap-1.5"><Source kind="coingecko" /><Source kind="jupiter" /><Source kind="devnet" /></div>
            </Disclosure>
            <Disclosure title="What's committed, and when">
              <ul className="space-y-2">
                <li><b className="text-ink">A preview you close</b> moves nothing. Nothing is signed until you confirm.</li>
                <li><b className="text-ink">A transaction that fails</b> moves nothing. Solana applies all of it or none of it, and Semester only reports success after checking the plan on chain.</li>
                <li><b className="text-ink">A confirmed sponsorship</b> is committed: the escrow holds it for {meta?.name ?? "the student"} and pays it out week by week. The sponsor can&apos;t withdraw it, and the program pays nobody else.</li>
                <li><b className="text-ink">Exceptional cases:</b> this devnet program can still be upgraded by one key, and a student who loses their wallet can&apos;t redirect unpaid weeks yet. Both are disclosed in <a className="text-forest underline" href="https://github.com/Femtech-web/semester/blob/main/SECURITY.md" target="_blank" rel="noreferrer">SECURITY.md</a>.</li>
              </ul>
            </Disclosure>
            <Disclosure title="Check it yourself on Solana">
              <ul className="space-y-2">
                <li>Plan account <a className="font-mono text-forest underline" href={explorer(plan.address, "address")} target="_blank" rel="noreferrer">{short(plan.address)}</a>, owned by the escrow program <a className="font-mono text-forest underline" href={explorer(PROGRAM, "address")} target="_blank" rel="noreferrer">{short(PROGRAM)}</a></li>
                <li>Vault holds {usdc(plan.vaultBalance).toFixed(2)} USDC; prepaid weeks not yet paid add up to {(usdc(plan.schedule.totalFunded) - usdc(plan.schedule.totalReleased)).toFixed(2)} {Math.abs(usdc(plan.vaultBalance) - (usdc(plan.schedule.totalFunded) - usdc(plan.schedule.totalReleased))) < 1e-6 ? "✓" : "✗"}</li>
                <li>Pays only <span className="font-mono">{short(plan.schedule.recipient)}</span></li>
                <li>{verified ? "This link's name and amounts hash to the value stored on chain ✓" : "This link's details do not match the hash stored on chain ✗"}</li>
                <li><a className="inline-flex items-center gap-1 text-forest underline" href={`/proof?plan=${plan.address}`}>Run every check <ExternalLink size={12} /></a></li>
              </ul>
            </Disclosure>
            {isStudent ? (
              <div id="cash-out">
                <Disclosure title="Cash out to naira" open>
                  <p>Your allowance arrives as USDC in this wallet. To spend it as naira, send it to an off-ramp that pays Nigerian bank accounts, such as PAJ Cash (Solana-native) or Busha, Yellow Card and Quidax. Semester doesn&apos;t move your money off chain; the rate you get is set by the off-ramp and can differ from CoinGecko&apos;s.</p>
                  <div className="mt-3 flex flex-wrap gap-2">{[["PAJ Cash", "https://paj.cash"], ["Busha", "https://busha.co"], ["Yellow Card", "https://yellowcard.io"], ["Quidax", "https://quidax.com"]].map(([n, u]) => <a key={n} href={u} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full border border-line bg-card px-3 py-1.5 text-[13px] font-medium hover:border-forest">{n}<ExternalLink size={12} /></a>)}</div>
                </Disclosure>
              </div>
            ) : null}
          </section>
        </div>
      </main>
      <Footer />
      {sponsorFrom !== null && meta && !blocked ? <SponsorFlow schedule={schedule} plan={plan} meta={meta} p={p} startWeek={sponsorFrom} onClose={() => setSponsorFrom(null)} onDone={load} /> : null}
    </>
  );
}

function Disclosure({ title, children, open = false }: { title: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group mt-4 rounded-2xl border border-line bg-card p-5 text-[14px] leading-relaxed text-muted">
      <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-ink">{title}<ChevronDown size={18} className="transition group-open:rotate-180" /></summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}
