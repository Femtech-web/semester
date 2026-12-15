import Link from "next/link";
import { Button, Card, Footer, Header, Pill } from "@/components/ui";
import evidence from "@/data/contribution-checks.json";

const demo = process.env.NEXT_PUBLIC_DEMO_PLAN_URL;

const steps = [
  ["Create a semester", "Your weekly need and how many weeks. Fixed in dollars, shown in your currency."],
  ["Share one link", "Send it to the family group. Nobody needs to install anything to see it."],
  ["Anyone prepays a week", "With the crypto they already hold. Every contribution is checked before it's accepted."],
  ["Get paid every week", "Each funded week arrives on its own. Nobody can take a prepaid week back."],
];

export default function Home() {
  const rows = (evidence.rows as { token: string; verdict: string; marketCostPct: number; weeksFunded: number; wanted: number }[])
    .filter((r) => ["ANT", "SOL", "COIN"].includes(r.token));
  return (
    <>
      <Header />
      <section className="rise pt-6">
        <h1 className="font-display text-[40px] font-semibold leading-[1.05] tracking-tight">Your family funds your semester together.</h1>
        <p className="mt-4 text-[17px] leading-relaxed text-muted">
          Different people turn the crypto they already hold into one prepaid weekly allowance. No more asking every week.
        </p>
        <div className="mt-7 space-y-3">
          <Button href="/new">Start my semester</Button>
          {demo ? <Button kind="quiet" href={demo}>See a funded semester</Button> : null}
        </div>
      </section>

      <section className="mt-12 space-y-3">
        {steps.map(([t, d], i) => (
          <div key={t} className="flex gap-4">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink text-[13px] font-semibold text-paper">{i + 1}</span>
            <div>
              <h3 className="text-[16px] font-semibold">{t}</h3>
              <p className="text-[14px] leading-relaxed text-muted">{d}</p>
            </div>
          </div>
        ))}
      </section>

      <Card className="mt-10">
        <h2 className="font-display text-[20px] font-semibold">Not every token can pay for a week</h2>
        <p className="mt-1 text-[14px] leading-relaxed text-muted">
          Before a contribution is accepted, Semester compares CoinGecko&apos;s market value with what selling it would really return on Solana, and counts the full weeks it covers. Live results for one ₦25,000 week:
        </p>
        <ul className="mt-4 divide-y divide-line">
          {rows.map((r) => (
            <li key={r.token} className="flex items-center justify-between py-3 text-[14px]">
              <span className="font-medium">{r.token}</span>
              <span className="flex items-center gap-2 text-muted">
                {r.verdict === "refuse" ? `would lose ${r.marketCostPct.toFixed(1)}%` : `${r.marketCostPct.toFixed(2)}% cost · ${r.weeksFunded} weeks`}
                <Pill tone={r.verdict === "refuse" ? "red" : "green"}>{r.verdict === "refuse" ? "Refused" : "Accepted"}</Pill>
              </span>
            </li>
          ))}
        </ul>
        <Link href="/proof" className="mt-2 inline-block text-[14px] underline underline-offset-4">See every check and transaction</Link>
      </Card>

      <Footer />
    </>
  );
}
