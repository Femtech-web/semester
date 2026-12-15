import Link from "next/link";
import { ArrowRight, CalendarCheck, Link2, Coins, BadgeCheck, ShieldCheck, Ban, Activity } from "lucide-react";
import { Button, Footer, Header, Pill, Source } from "@/components/ui";
import { PlanCard } from "@/components/PlanCard";
import { loadPlan } from "@/lib/planData";
import { decodeMeta } from "@/lib/plan";
import evidence from "@/data/contribution-checks.json";
import lifecycle from "@/data/lifecycle.json";
import reduced from "@/data/reduce-settle.json";

export const revalidate = 30;

const demo = process.env.NEXT_PUBLIC_DEMO_PLAN_URL ?? "";

const steps = [
  { icon: CalendarCheck, title: "Plan the semester", text: "Your weekly need and how many weeks. Held in USDC, shown in your currency." },
  { icon: Link2, title: "Share one link", text: "Send it to the family group. Each person sees which weeks are still open." },
  { icon: Coins, title: "Anyone prepays a week", text: "With USDC, SOL or a long-tail token, checked against the live market first." },
  { icon: BadgeCheck, title: "Paid every week", text: "Each prepaid week arrives on its own, committed to the student from the moment it's confirmed." },
];

export default async function Home() {
  const [path, query] = demo.split("?");
  const address = path?.split("/").pop() ?? "";
  const meta = decodeMeta(new URLSearchParams(query ?? "").get("p"));
  const plan = address ? await loadPlan(address, meta?.currency ?? "ngn").catch(() => null) : null;
  // when the featured semester is fully prepaid, send visitors to a demo semester that still has open weeks
  const sponsorHref = plan?.weeks.some((w) => w.state === "unfunded") ? demo : "/demo";
  const L = lifecycle as unknown as { steps: { id: string; data?: any }[] };
  const ant = L.steps.find((s) => s.id === "fund-b-check")?.data;
  const coin = L.steps.find((s) => s.id === "refuse-coin-check")?.data;
  const R = reduced as unknown as { wanted: number; weeks: number; reasons: string[] };
  const pearlLoss = R.reasons?.[0]?.match(/([\d.]+)%/)?.[1];
  const baseline = [
    ant && { token: "ANT", note: "no CoinGecko coin page", shown: `${ant.wanted} weeks`, real: `${ant.weeks} weeks, ${Math.max(0, ant.marketCostPct).toFixed(2)}% lost`, verdict: "Accepted", tone: "green" as const, why: "Deep enough: what selling returns matches the displayed value." },
    { token: "PEARL", note: "no CoinGecko coin page", shown: `${R.wanted} weeks`, real: `${R.weeks} weeks guaranteed`, verdict: "Reduced", tone: "amber" as const, why: `Selling enough for ${R.wanted} weeks returns ${pearlLoss ?? "2.4"}% less than displayed. A price-only app would promise weeks the sale can't fully fund.` },
    coin && { token: "COIN", note: "listed, $67k reported reserves", shown: "1 week", real: `loses ${coin.marketCostPct.toFixed(1)}%`, verdict: "Refused", tone: "red" as const, why: `Worth $${coin.referenceUsd} at the displayed price, but selling returns $${coin.expectedUsdc.toFixed(2)}. The sponsor would quietly lose ${coin.marketCostPct.toFixed(1)}% of the gift.` },
  ].filter(Boolean) as { token: string; note: string; shown: string; real: string; verdict: string; tone: "green" | "amber" | "red"; why: string }[];
  const rows = (evidence.rows as { token: string; verdict: string; marketCostPct: number; weeksFunded: number; coinGeckoCoinId: string | null }[]).filter((r) => ["SOL", "ANT", "COIN"].includes(r.token));

  return (
    <>
      <Header />
      <main className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <section className="grid items-center gap-10 pb-16 pt-6 lg:grid-cols-[1.1fr_0.9fr] lg:gap-14 lg:pt-14">
          <div className="rise">
            <Pill tone="green"><Activity size={12} /> Live on Solana devnet · priced by CoinGecko</Pill>
            <h1 className="mt-5 font-display text-[46px] font-semibold leading-[0.98] tracking-[-0.02em] sm:text-[64px] lg:text-[76px]">
              A semester,<br /><span className="text-forest">funded together.</span>
            </h1>
            <p className="mt-6 max-w-xl text-[18px] leading-relaxed text-muted">
              Family and friends each prepay a week of a student&apos;s allowance with the crypto they already hold. Each confirmed week is committed to the student and arrives on its own.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button href="/new">Start a semester <ArrowRight size={17} /></Button>
              <Button kind="quiet" href={sponsorHref}>Sponsor a demo semester</Button>
            </div>
            <dl className="mt-10 grid max-w-lg grid-cols-3 gap-4">
              {[["0 SOL", "needed by the student"], ["2%", "max market cost"], ["≈ $0.02", "network cost to prepay a week"]].map(([n, l]) => (
                <div key={l}><dt className="font-display text-[26px] font-semibold text-forest">{n}</dt><dd className="text-[13px] leading-snug text-muted">{l}</dd></div>
              ))}
            </dl>
          </div>
          <div className="rise [animation-delay:120ms]">
            {plan && meta ? <PlanCard plan={plan} meta={meta} href={sponsorHref} /> : (
              <div className="flex min-h-[420px] flex-col items-center justify-center rounded-[32px] border border-dashed border-line bg-card p-8 text-center">
                <p className="text-[16px] font-semibold">The live demo semester didn&apos;t load from Solana devnet.</p>
                <p className="mt-2 max-w-sm text-[14px] text-muted">Devnet or the demo server may be busy. Nothing here is simulated, so it shows nothing instead.</p>
                <a href="/" className="mt-5 rounded-full bg-forest px-5 py-2.5 text-[14px] font-semibold text-white">Try again</a>
              </div>
            )}
          </div>
        </section>

        <section id="how" className="scroll-mt-8 border-t border-line py-16">
          <h2 className="font-display text-[32px] font-semibold tracking-tight sm:text-[40px]">No more asking every week.</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(({ icon: Icon, title, text }, i) => (
              <div key={title} className="rounded-3xl border border-line bg-card p-6">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-mint text-forest"><Icon size={20} /></span>
                <p className="mt-5 text-[12px] font-semibold uppercase tracking-wider text-faint">Step {i + 1}</p>
                <h3 className="mt-1 text-[18px] font-semibold">{title}</h3>
                <p className="mt-2 text-[14.5px] leading-relaxed text-muted">{text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="border-t border-line py-16">
          <div className="grid gap-6 lg:grid-cols-[0.8fr_1.2fr] lg:items-end">
            <h2 className="font-display text-[32px] font-semibold tracking-tight sm:text-[40px]">A token&apos;s price isn&apos;t what it can pay for.</h2>
            <p className="text-[16.5px] leading-relaxed text-muted">A wallet shows tokens at their displayed price. Semester asks a harder question: if we sold them right now, how many full weeks would that really fund? CoinGecko&apos;s onchain data and a live Jupiter quote answer it, including for tokens that have no CoinGecko coin page.</p>
          </div>
          <div className="mt-8 overflow-hidden rounded-3xl border border-line bg-card">
            <div className="hidden grid-cols-[1fr_1fr_1fr_2fr] gap-4 border-b border-line bg-paper px-6 py-3 text-[12px] font-semibold uppercase tracking-wider text-faint sm:grid"><span>Token</span><span>Price alone says</span><span>Semester says</span><span>Why</span></div>
            {baseline.map((b) => (
              <div key={b.token} className="grid gap-2 border-b border-line px-6 py-5 last:border-0 sm:grid-cols-[1fr_1fr_1fr_2fr] sm:gap-4">
                <div><p className="text-[16px] font-semibold">{b.token}</p><p className="text-[12.5px] text-muted">{b.note}</p></div>
                <p className="text-[15px] tabular text-muted"><span className="text-[12px] text-faint sm:hidden">Price alone: </span>{b.shown}</p>
                <div><Pill tone={b.tone}>{b.verdict}</Pill><p className="mt-1 text-[13.5px] tabular">{b.real}</p></div>
                <p className="text-[14px] leading-relaxed text-muted">{b.why}</p>
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-paper px-6 py-4">
              <div className="flex flex-wrap gap-2"><Source kind="coingecko" /><Source kind="jupiter" /></div>
              <Link href="/proof" className="flex items-center gap-1.5 text-[14px] font-semibold text-forest">Check these on Solana <ArrowRight size={15} /></Link>
            </div>
          </div>
        </section>

        <section className="mb-4 overflow-hidden rounded-[32px] bg-forest px-6 py-12 text-white sm:px-12">
          <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-display text-[30px] font-semibold leading-tight sm:text-[38px]">Start your semester in a minute.</h2>
              <p className="mt-2 max-w-md text-[15px] text-mint">One plan, one link. Your family does the rest, a week at a time.</p>
            </div>
            <Link href="/new" className="inline-flex h-12 items-center gap-2 rounded-full bg-mint px-6 text-[15px] font-semibold text-forest hover:bg-white">Start a semester <ArrowRight size={17} /></Link>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
