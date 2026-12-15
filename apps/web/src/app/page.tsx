import Link from "next/link";
import { ArrowRight, CalendarCheck, Link2, Coins, BadgeCheck, ShieldCheck, Ban, Activity } from "lucide-react";
import { Button, Footer, Header, Pill, Source } from "@/components/ui";
import { PlanCard } from "@/components/PlanCard";
import { loadPlan } from "@/lib/planData";
import { decodeMeta } from "@/lib/plan";
import evidence from "@/data/contribution-checks.json";

export const revalidate = 30;

const demo = process.env.NEXT_PUBLIC_DEMO_PLAN_URL ?? "";

const steps = [
  { icon: CalendarCheck, title: "Plan the semester", text: "Your weekly need and how many weeks. Held in USDC, shown in your currency." },
  { icon: Link2, title: "Share one link", text: "Send it to the family group. Each person sees which weeks are still open." },
  { icon: Coins, title: "Anyone prepays a week", text: "With USDC, SOL or a long-tail token, checked against the live market first." },
  { icon: BadgeCheck, title: "Paid every week", text: "Each prepaid week arrives on its own. Nobody can take it back." },
];

export default async function Home() {
  const [path, query] = demo.split("?");
  const address = path?.split("/").pop() ?? "";
  const meta = decodeMeta(new URLSearchParams(query ?? "").get("p"));
  const plan = address ? await loadPlan(address, meta?.currency ?? "ngn").catch(() => null) : null;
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
              Family and friends each prepay a week of a student&apos;s allowance with the crypto they already hold. Every week arrives on its own, and nobody can take it back.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button href="/new">Start a semester <ArrowRight size={17} /></Button>
              {demo ? <Button kind="quiet" href={demo}>Sponsor Tolu&apos;s semester</Button> : null}
            </div>
            <dl className="mt-10 grid max-w-lg grid-cols-3 gap-4">
              {[["0 SOL", "needed by the student"], ["2%", "max market cost"], ["0", "ways to take a week back"]].map(([n, l]) => (
                <div key={l}><dt className="font-display text-[26px] font-semibold text-forest">{n}</dt><dd className="text-[13px] leading-snug text-muted">{l}</dd></div>
              ))}
            </dl>
          </div>
          <div className="rise [animation-delay:120ms]">
            {plan && meta ? <PlanCard plan={plan} meta={meta} href={demo} /> : (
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

        <section className="grid gap-10 border-t border-line py-16 lg:grid-cols-2">
          <div>
            <h2 className="font-display text-[32px] font-semibold tracking-tight sm:text-[40px]">Not every token can pay for a week.</h2>
            <p className="mt-4 max-w-lg text-[16.5px] leading-relaxed text-muted">
              Before a contribution is accepted, Semester compares what the tokens are worth on CoinGecko with what selling them would really return, then counts the full weeks that covers. Thin markets get fewer weeks or a clear no.
            </p>
            <div className="mt-5 flex flex-wrap gap-2"><Source kind="coingecko" /><Source kind="jupiter" /></div>
          </div>
          <div className="rounded-3xl border border-line bg-card p-2">
            {rows.map((r) => (
              <div key={r.token} className="flex items-center justify-between gap-3 rounded-2xl px-4 py-4 even:bg-paper">
                <div>
                  <p className="text-[16px] font-semibold">{r.token}</p>
                  <p className="text-[13px] text-muted">{r.coinGeckoCoinId ? "Listed on CoinGecko" : "No CoinGecko coin page: priced from onchain pools"}</p>
                </div>
                <div className="text-right">
                  {r.verdict === "refuse" ? <Pill tone="red"><Ban size={12} /> Refused</Pill> : <Pill tone="green"><ShieldCheck size={12} /> {r.weeksFunded} weeks</Pill>}
                  <p className="mt-1 text-[13px] tabular text-muted">{r.verdict === "refuse" ? `would lose ${r.marketCostPct.toFixed(1)}%` : `${Math.max(0, r.marketCostPct).toFixed(2)}% market cost`}</p>
                </div>
              </div>
            ))}
            <Link href="/proof" className="flex items-center justify-between rounded-2xl px-4 py-4 text-[14px] font-medium text-forest hover:bg-mint-2">Verify every check and transaction on Solana <ArrowRight size={16} /></Link>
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
