"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Button, Card, Footer, Header, WalletChoice } from "@/components/ui";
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [qr, setQr] = useState("");

  useEffect(() => {
    setRate(null);
    api<{ rate: number }>(`/api/rate?vs=${currency}`).then((r) => setRate(r.rate)).catch(() => setRate(null));
  }, [currency]);

  const usdcWeek = rate ? weekly / rate : null;

  async function create() {
    if (!signer.publicKey) return;
    setBusy(true); setError("");
    try {
      const built = await api<{ tx: string; schedule: string; p: string }>("/api/plan", { recipient: signer.publicKey.toBase58(), name, currency, weeklyLocal: weekly, weeks, weekSecs });
      await signer.run(built);
      const url = `${location.origin}/s/${built.schedule}?p=${built.p}`;
      setLink(url);
      setQr(await QRCode.toDataURL(url, { margin: 1, width: 220, color: { dark: "#1b1a17", light: "#ffffff" } }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (link) {
    const text = encodeURIComponent(`I've set up my semester allowance. If you'd like to help, you can prepay a week here: ${link}`);
    return (
      <>
        <Header />
        <section className="rise pt-4">
          <h1 className="font-display text-[32px] font-semibold leading-tight">Your semester is ready.</h1>
          <p className="mt-2 text-[16px] text-muted">Share this one link with the people who support you. Each of them can prepay one week or several.</p>
          <Card className="mt-6 flex flex-col items-center gap-4">
            {qr ? <img src={qr} alt="QR code for your semester link" width={180} height={180} /> : null}
            <p className="break-all text-center font-mono text-[12px] text-muted">{link}</p>
          </Card>
          <div className="mt-5 space-y-3">
            <Button href={`https://wa.me/?text=${text}`}>Share on WhatsApp</Button>
            <Button kind="quiet" onClick={() => navigator.clipboard.writeText(link)}>Copy link</Button>
            <Button kind="quiet" href={link.replace(location.origin, "")}>Open my semester</Button>
          </div>
        </section>
        <Footer />
      </>
    );
  }

  return (
    <>
      <Header />
      <section className="rise pt-2">
        <h1 className="font-display text-[32px] font-semibold leading-tight">Plan your semester</h1>
        <p className="mt-2 text-[16px] text-muted">How much do you need each week, and for how many weeks?</p>

        <div className="mt-6 space-y-5">
          <label className="block">
            <span className="text-[14px] font-medium">Your first name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} placeholder="Tolu" className="mt-1.5 h-12 w-full rounded-xl border border-line bg-card px-4 text-[16px] outline-none focus:border-ink" />
          </label>

          <div>
            <span className="text-[14px] font-medium">Each week you need</span>
            <div className="mt-1.5 flex gap-2">
              <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="h-12 rounded-xl border border-line bg-card px-3 text-[16px]">
                {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.symbol} {c.code.toUpperCase()}</option>)}
              </select>
              <input type="number" inputMode="decimal" value={weekly} onChange={(e) => setWeekly(Number(e.target.value))} className="h-12 w-full rounded-xl border border-line bg-card px-4 text-[16px] outline-none focus:border-ink" />
            </div>
            <p className="mt-2 text-[13px] text-muted">
              {usdcWeek ? <>≈ <b className="text-ink">{usdcWeek.toFixed(2)} USDC</b> a week at {money(rate!, currency)} per USDC (CoinGecko, live).</> : "Fetching today's rate…"}
              {" "}Your allowance is held in USDC, so {CURRENCIES.find((c) => c.code === currency)?.label.toLowerCase()} amounts are estimates that move with the exchange rate.
            </p>
          </div>

          <div>
            <span className="text-[14px] font-medium">Number of weeks</span>
            <div className="mt-1.5 flex items-center gap-3">
              <button className="h-12 w-12 rounded-xl border border-line bg-card text-[20px]" onClick={() => setWeeks(Math.max(1, weeks - 1))}>−</button>
              <span className="w-16 text-center text-[20px] font-semibold">{weeks}</span>
              <button className="h-12 w-12 rounded-xl border border-line bg-card text-[20px]" onClick={() => setWeeks(Math.min(26, weeks + 1))}>+</button>
              <span className="text-[14px] text-muted">{usdcWeek ? `${money(weekly * weeks, currency)} in total` : ""}</span>
            </div>
          </div>

          <div>
            <span className="text-[14px] font-medium">Week length</span>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {[[DEMO_WEEK_SECS, "Demo: 2 minutes"], [REAL_WEEK_SECS, "Real: 7 days"]].map(([v, l]) => (
                <button key={v} onClick={() => setWeekSecs(Number(v))} className={`h-11 rounded-xl border text-[14px] ${weekSecs === v ? "border-ink bg-ink text-paper" : "border-line bg-card"}`}>{l}</button>
              ))}
            </div>
            <p className="mt-2 text-[13px] text-muted">Demo weeks let you watch payouts arrive in minutes. The first week starts a minute after you create the plan.</p>
          </div>
        </div>

        <Card className="mt-7 space-y-4">
          <WalletChoice purpose="Your allowance is paid to this wallet." />
          {signer.publicKey ? <Button onClick={create} disabled={busy || !name || !(weekly > 0) || !rate}>{busy ? "Creating…" : "Create my semester"}</Button> : null}
          {error ? <p className="text-[14px] text-red">{error}</p> : null}
        </Card>
      </section>
      <Footer />
    </>
  );
}
