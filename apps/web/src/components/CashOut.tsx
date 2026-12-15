"use client";
import { useEffect, useState } from "react";
import { Banknote, CheckCircle2, ExternalLink, Landmark, Loader2, PenLine, XCircle } from "lucide-react";
import { Button, Pill } from "@/components/ui";
import { api, useSigner } from "@/lib/client";

interface Bank { name: string; code: string }
interface Account { account_number: string; account_name: string; bank_code: string; bank_name: string }
interface Quote { id: string; rate: string; source_amount: string; destination_amount: string; expires_at: string }
interface Order { id: string; reference: string; status: string; rate: string; source: { amount: string }; destination: { amount: string }; credit?: { transaction_hash: string; confirmed_at: string }; created_at: string; updated_at: string }

const TEST_ACCOUNTS = [["1111111111", "completes"], ["7777777777", "completes slowly"], ["2222222222", "bank rejects"], ["5555555555", "payout fails"]] as const;
const HANDOFF = [["PAJ Cash", "https://paj.cash"], ["Busha", "https://busha.co"], ["Yellow Card", "https://yellowcard.io"], ["Quidax", "https://quidax.com"]] as const;
const naira = (v: string | number) => `₦${Number(v).toLocaleString("en-NG", { maximumFractionDigits: 2 })}`;
const STEPS = ["awaiting_payment", "processing", "completed"];
const LABEL: Record<string, string> = { awaiting_payment: "Waiting for the USDC deposit", processing: "Deposit received; paying the bank", completed: "Paid to the bank account", failed: "Failed", expired: "Expired" };

/** Student cash-out to a Nigerian bank account through Pulse's test environment. */
export function CashOut({ schedule, coingeckoRate, currency }: { schedule: string; coingeckoRate: number | null; currency: string }) {
  const signer = useSigner();
  const wallet = signer.publicKey?.toBase58() ?? "";
  const [banks, setBanks] = useState<Bank[] | null>(null);
  const [unavailable, setUnavailable] = useState("");
  const [balance, setBalance] = useState<number | null>(null);
  const [bankCode, setBankCode] = useState("000013");
  const [accountNumber, setAccountNumber] = useState("1111111111");
  const [amount, setAmount] = useState("");
  const [quoted, setQuoted] = useState<{ quote: Quote; account: Account; token: string; message: string } | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());

  const loadBanks = () => api<{ banks: Bank[] }>("/api/cashout").then((d) => { setBanks(d.banks); setUnavailable(""); }).catch((e) => setUnavailable((e as Error).message));
  useEffect(() => { if (currency === "ngn") loadBanks(); }, [currency]);
  useEffect(() => {
    if (!wallet || currency !== "ngn") return;
    api<{ usdc: number }>("/api/cashout", { action: "balance", schedule, wallet }).then((d) => { setBalance(d.usdc); setAmount((a) => a || String(Math.floor(d.usdc * 100) / 100)); }).catch(() => {});
  }, [wallet, schedule, currency, order?.status]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (!order || ["completed", "failed", "expired"].includes(order.status)) return;
    const t = setInterval(() => api<Order>(`/api/cashout?order=${order.id}`).then(setOrder).catch(() => {}), 4000);
    return () => clearInterval(t);
  }, [order]);

  async function step(name: string, fn: () => Promise<void>) {
    setBusy(name); setError("");
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(""); }
  }
  const getQuote = () => step("quote", async () => setQuoted(await api("/api/cashout", { action: "quote", schedule, wallet, amount, bankCode, accountNumber })));
  const authorize = () => step("order", async () => {
    const q = quoted!;
    const signature = await signer.signMessage(q.message);
    setOrder(await api<Order>("/api/cashout", { action: "order", schedule, wallet, quote: q.quote, account: q.account, token: q.token, signature }));
  });

  const handoff = (
    <div className="mt-3 flex flex-wrap gap-2">{HANDOFF.map(([n, u]) => <a key={n} href={u} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full border border-line bg-card px-3 py-1.5 text-[13px] font-medium hover:border-forest">{n}<ExternalLink size={12} /></a>)}</div>
  );
  if (currency !== "ngn" || unavailable) {
    return (
      <div>
        {unavailable && currency === "ngn" ? <p className="mb-3 rounded-xl bg-amber-soft px-3 py-2 text-[13px] text-amber">Pulse&apos;s test service isn&apos;t responding right now. <button onClick={loadBanks} className="font-semibold underline underline-offset-4">Try again</button></p> : null}
        <p>Your allowance arrives as USDC in this wallet. To spend it locally, send it to an off-ramp. The rate you get is set by the off-ramp and can differ from CoinGecko&apos;s.</p>{handoff}
      </div>
    );
  }

  const secsLeft = quoted ? Math.max(0, Math.floor((Date.parse(quoted.quote.expires_at) - now) / 1000)) : 0;
  const spread = quoted && coingeckoRate ? (Number(quoted.quote.rate) / coingeckoRate - 1) * 100 : null;
  const field = "h-11 w-full rounded-xl border border-line bg-paper px-3 text-[15px] text-ink focus:border-forest focus:outline-none focus-visible:ring-2 focus-visible:ring-forest/30";

  return (
    <div className="text-ink">
      <div className="flex flex-wrap items-center gap-2 text-[12.5px]"><Pill tone="amber">Pulse test environment</Pill><span className="text-muted">Pulse simulates the deposit, so your test USDC stays in your wallet.</span></div>

      {order ? (
        <div className="mt-4">
          <ol className="space-y-2.5">
            {["authorized", ...STEPS].map((s) => {
              const terminalBad = ["failed", "expired"].includes(order.status);
              const reached = s === "authorized" || STEPS.indexOf(order.status) >= STEPS.indexOf(s);
              const active = s === order.status;
              return (
                <li key={s} className={`flex items-center gap-2.5 text-[14px] ${reached ? "text-ink" : "text-faint"}`}>
                  {reached && !(active && s !== "completed") ? <CheckCircle2 size={17} className="text-forest" /> : active && !terminalBad ? <Loader2 size={17} className="animate-spin text-forest" /> : <span className="h-[17px] w-[17px] rounded-full border border-line" />}
                  {s === "authorized" ? "You authorized the cash-out" : LABEL[s]}
                </li>
              );
            })}
            {["failed", "expired"].includes(order.status) ? <li className="flex items-center gap-2.5 text-[14px] font-semibold text-red"><XCircle size={17} />{LABEL[order.status]}: Pulse didn&apos;t pay this order, and no money left your wallet.</li> : null}
          </ol>
          <div className="mt-4 rounded-2xl border border-line bg-paper p-4 text-[13px]">
            <p className="flex items-center gap-2 text-[14px] font-semibold"><Banknote size={16} className="text-forest" />Pulse receipt</p>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
              <dt className="text-muted">Status</dt><dd className="font-semibold">{order.status}</dd>
              <dt className="text-muted">You send</dt><dd className="tabular">{order.source.amount} USDC on Solana</dd>
              <dt className="text-muted">Bank receives</dt><dd className="tabular font-semibold">{naira(order.destination.amount)}</dd>
              <dt className="text-muted">Rate</dt><dd className="tabular">{naira(order.rate)} per USDC</dd>
              <dt className="text-muted">To</dt><dd>{quoted?.account.account_name}, account ending {quoted?.account.account_number.slice(-4)}</dd>
              <dt className="text-muted">Order</dt><dd className="break-all font-mono text-[12px]">{order.id}</dd>
              <dt className="text-muted">Reference</dt><dd className="break-all font-mono text-[12px]">{order.reference}</dd>
              {order.credit ? <><dt className="text-muted">Deposit</dt><dd className="break-all text-[12px]">Simulated by Pulse at {order.credit.confirmed_at.slice(11, 19)} UTC</dd></> : null}
              <dt className="text-muted">Updated</dt><dd className="tabular">{order.updated_at.slice(11, 19)} UTC</dd>
            </dl>
          </div>
          <button className="mt-3 text-[13.5px] font-semibold text-forest underline underline-offset-4" onClick={() => { setOrder(null); setQuoted(null); }}>Start another cash-out</button>
        </div>
      ) : quoted ? (
        <div className="mt-4">
          <div className="rounded-2xl border border-line bg-paper p-4">
            <p className="text-[13px] text-muted">You send {quoted.quote.source_amount} USDC and the bank receives</p>
            <p className="mt-1 font-display text-[32px] font-semibold leading-none tabular text-forest">{naira(quoted.quote.destination_amount)}</p>
            <p className="mt-2 text-[13px] text-muted">Pulse rate {naira(quoted.quote.rate)} per USDC{spread !== null ? <> · CoinGecko {naira(coingeckoRate!)} ({spread >= 0 ? "+" : ""}{spread.toFixed(2)}%)</> : null}</p>
            <p className="mt-3 flex items-center gap-2 text-[13.5px]"><Landmark size={15} className="text-forest" />{quoted.account.account_name} · {quoted.account.bank_name} · ending {quoted.account.account_number.slice(-4)} <CheckCircle2 size={14} className="text-forest" /></p>
          </div>
          <p className="mt-3 text-[13px] text-muted">{secsLeft ? `This quote holds for ${Math.floor(secsLeft / 60)}:${String(secsLeft % 60).padStart(2, "0")}. ` : "This quote has expired. "}Signing authorizes exactly this amount, rate and account. It doesn&apos;t move any tokens.</p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            {secsLeft ? <Button onClick={authorize} disabled={!!busy}>{busy === "order" ? <Loader2 size={16} className="animate-spin" /> : <PenLine size={16} />}Sign and cash out</Button> : <Button onClick={getQuote} disabled={!!busy}>Get a new quote</Button>}
            <Button kind="quiet" onClick={() => setQuoted(null)}>Change</Button>
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <p className="text-[14px]">You&apos;ve received <b className="tabular">{balance === null ? "…" : balance.toFixed(2)} USDC</b>. Pulse pays Nigerian bank accounts from 10 USDC.</p>
          <label className="block text-[13px] font-medium">Bank
            <select className={`${field} mt-1`} value={bankCode} onChange={(e) => setBankCode(e.target.value)} disabled={!banks}>
              {(banks ?? [{ name: "Loading banks…", code: bankCode }]).map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
            </select>
          </label>
          <label className="block text-[13px] font-medium">Account number
            <input className={`${field} mt-1 font-mono tabular`} inputMode="numeric" maxLength={10} value={accountNumber} onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ""))} />
          </label>
          <div className="flex flex-wrap gap-1.5">{TEST_ACCOUNTS.map(([n, l]) => <button key={n} onClick={() => setAccountNumber(n)} className={`rounded-full border px-2.5 py-1 text-[12px] ${accountNumber === n ? "border-forest bg-mint text-forest" : "border-line text-muted hover:border-faint"}`}>{n} · {l}</button>)}</div>
          <label className="block text-[13px] font-medium">Amount (USDC)
            <input className={`${field} mt-1 tabular`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} />
          </label>
          <Button onClick={getQuote} disabled={!!busy || !wallet || !banks || (balance !== null && balance < 10)} className="w-full sm:w-auto">{busy === "quote" ? <Loader2 size={16} className="animate-spin" /> : null}Verify account and get a quote</Button>
          {balance !== null && balance < 10 ? <p className="text-[13px] text-muted">Once 10 USDC has arrived, you can cash out here. Or use another off-ramp:</p> : null}
          {balance !== null && balance < 10 ? handoff : null}
        </div>
      )}
      {error ? <p role="alert" className="mt-3 rounded-xl bg-red-soft px-3 py-2 text-[13px] text-red">{error}</p> : null}
    </div>
  );
}
