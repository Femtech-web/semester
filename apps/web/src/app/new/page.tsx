"use client";
import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Copy, MessageCircle, ArrowRight, CheckCircle2, Minus, Plus } from "lucide-react";
import { Button, Card, Footer, Header, Source, WalletChoice } from "@/components/ui";
import { WeekGrid } from "@/components/WeekGrid";
import { api, useSigner } from "@/lib/client";
import { CURRENCIES, DEMO_WEEK_SECS, REAL_WEEK_SECS, money } from "@/lib/plan";

export default function NewSemester() {
  const signer = useSigner();
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState("ngn");
  const [weekly, setWeekly] = useState(25000);
  const [weeks, setWeeks] = useState(14);
  const [weekSecs, setWeekSecs] = useState(DEMO_WEEK_SECS);
  const [rate, setRate] = useState<number | null>(null);
  const [rateError, setRateError] = useState("");
  const [rateTry, setRateTry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setRate(null); setRateError("");
    api<{ rate: number }>(`/api/rate?vs=${currency}`).then((r) => setRate(r.rate)).catch((e) => setRateError((e as Error).message));
  }, [currency, rateTry]);

  const usdcWeek = rate ? weekly / rate : null;
  const preview = useMemo(() => {
    const start = Math.floor(Date.now() / 1000) + 60;
    return Array.from({ length: weeks }, (_, i) => ({ index: i, startsAt: start + i * weekSecs, state: "unfunded" as const, funder: null }));
  }, [weeks, weekSecs]);

  async function create() {
    if (!signer.publicKey) return;
    setBusy(true); setError("");
    try {
      const built = await api<{ tx: string; schedule: string; p: string }>("/api/plan", { recipient: signer.publicKey.toBase58(), name, currency, weeklyLocal: weekly, weeks, weekSecs });
      await signer.run(built);
      const url = `${location.origin}/s/${built.schedule}?p=${built.p}`;
      setLink(url);
      setQr(await QRCode.toDataURL(url, { margin: 1, width: 260, color: { dark: "#0f3d2e", light: "#ffffff" } }));
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  if (link) {
    const text = encodeURIComponent(`I've set up my semester allowance. If you'd like to help, you can prepay a week here: ${link}`);
    return (
      <>
        <Header />
        <main className="mx-auto grid w-full max-w-5xl gap-10 px-4 pt-6 sm:px-6 lg:grid-cols-2 lg:items-center">
          <section className="rise">
            <CheckCircle2 size={40} className="text-green" />
            <h1 className="mt-4 font-display text-[42px] font-semibold leading-[1.02] tracking-tight sm:text-[54px]">Your semester is ready.</h1>
            <p className="mt-4 max-w-md text-[17px] leading-relaxed text-muted">Share this one link with the people who support you. Each of them can prepay one week or several, with whatever crypto they hold.</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button href={`https://wa.me/?text=${text}`}><MessageCircle size={17} />Share on WhatsApp</Button>
              <Button kind="quiet" onClick={() => { navigator.clipboard.writeText(link); setCopied(true); }}><Copy size={16} />{copied ? "Copied" : "Copy link"}</Button>
            </div>
            <Button kind="ghost" href={link.replace(location.origin, "")} className="mt-6">Open my semester <ArrowRight size={16} /></Button>
          </section>
          <Card className="rise flex flex-col items-center gap-4 p-8">
            {qr ? <img src={qr} alt="QR code for your semester link" width={220} height={220} /> : null}
            <p className="break-all text-center font-mono text-[11.5px] text-muted">{link}</p>
          </Card>
        </main>
        <Footer />
      </>
    );
  }

  return (
    <>
      <Header />
      <main className="mx-auto grid w-full max-w-6xl gap-10 px-4 pt-4 sm:px-6 lg:grid-cols-[1fr_1fr] lg:gap-14">
        <section className="rise">
          <h1 className="font-display text-[40px] font-semibold leading-[1.02] tracking-tight sm:text-[52px]">Plan your semester.</h1>
          <p className="mt-3 text-[17px] text-muted">How much do you need each week, and for how many weeks?</p>

          <div className="mt-8 space-y-6">
            <label className="block">
              <span className="text-[14px] font-semibold">Your first name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} placeholder="Tolu" className="mt-2 h-13 w-full rounded-2xl border border-line bg-card px-4 py-3.5 text-[16px] outline-none focus:border-forest" />
            </label>
            <div>
              <span className="text-[14px] font-semibold">Each week you need</span>
              <div className="mt-2 flex gap-2">
                <select aria-label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className="rounded-2xl border border-line bg-card px-3 text-[16px]">
                  {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.symbol} {c.code.toUpperCase()}</option>)}
                </select>
                <input aria-label="Weekly amount" type="number" inputMode="decimal" value={weekly} onChange={(e) => setWeekly(Number(e.target.value))} className="w-full rounded-2xl border border-line bg-card px-4 py-3.5 text-[18px] font-semibold tabular outline-none focus:border-forest" />
              </div>
              <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
                {usdcWeek ? <>≈ <b className="text-ink">{usdcWeek.toFixed(2)} USDC</b> a week at {money(rate!, currency)} per USDC. </> : rateError ? <span className="text-red">{rateError} Semester never guesses a rate. <button className="font-semibold underline" onClick={() => setRateTry(rateTry + 1)}>Try again</button> </span> : "Fetching today's live rate… "}
                Your allowance is held in USDC; local amounts are estimates that move with the exchange rate.
              </p>
              <div className="mt-2"><Source kind="coingecko" /></div>
            </div>
            <div>
              <span className="text-[14px] font-semibold">Number of weeks</span>
              <div className="mt-2 flex items-center gap-3">
                <button aria-label="Fewer weeks" className="flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-card" onClick={() => setWeeks(Math.max(1, weeks - 1))}><Minus size={18} /></button>
                <span className="w-14 text-center text-[22px] font-semibold tabular">{weeks}</span>
                <button aria-label="More weeks" className="flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-card" onClick={() => setWeeks(Math.min(26, weeks + 1))}><Plus size={18} /></button>
                <span className="text-[14px] text-muted">{money(weekly * weeks, currency)} in total</span>
              </div>
            </div>
            <div>
              <span className="text-[14px] font-semibold">Week length</span>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {[[DEMO_WEEK_SECS, "Demo: 2 minutes"], [REAL_WEEK_SECS, "Real: 7 days"]].map(([v, l]) => (
                  <button key={v} onClick={() => setWeekSecs(Number(v))} className={`h-12 rounded-2xl border text-[14px] font-medium ${weekSecs === v ? "border-forest bg-forest text-white" : "border-line bg-card"}`}>{l}</button>
                ))}
              </div>
              <p className="mt-2 text-[13px] text-muted">Demo weeks let you watch payouts arrive within minutes. Week 1 starts a minute after you create the plan.</p>
            </div>
          </div>
        </section>

        <section className="rise space-y-4 [animation-delay:100ms] lg:pt-20">
          <Card>
            <p className="text-[13px] font-semibold uppercase tracking-wider text-faint">Preview</p>
            <p className="mt-2 font-display text-[26px] font-semibold">{name ? `${name}'s semester` : "Your semester"}</p>
            <p className="text-[14px] text-muted">{money(weekly || 0, currency)} a week · {weeks} weeks · all open</p>
            <div className="mt-5"><WeekGrid weeks={preview} periodSecs={weekSecs} /></div>
          </Card>
          <Card className="space-y-4">
            <WalletChoice purpose="Your allowance is paid to this wallet." />
            {signer.publicKey ? <Button onClick={create} disabled={busy || !name || !(weekly > 0) || !rate} className="w-full">{busy ? "Creating on Solana…" : "Create my semester"}</Button> : null}
            {error ? <p className="rounded-xl bg-red-soft px-3 py-2 text-[14px] text-red">{error}</p> : null}
          </Card>
        </section>
      </main>
      <Footer />
    </>
  );
}
