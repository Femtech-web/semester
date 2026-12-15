"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Wallet, ShieldCheck, FlaskConical, Radio, Activity } from "lucide-react";
import { useSigner, short } from "@/lib/client";

const WalletMultiButton = dynamic(() => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton), { ssr: false });

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2" aria-label="Semester home">
      <span className="grid grid-cols-2 gap-[3px] rounded-lg bg-forest p-[6px]">
        {[1, 1, 1, 0].map((on, i) => <span key={i} className={`h-[7px] w-[7px] rounded-[2px] ${on ? "bg-mint" : "bg-gold"}`} />)}
      </span>
      <span className="font-display text-[22px] font-semibold tracking-tight">Semester</span>
    </Link>
  );
}

export function Header() {
  return (
    <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
      <Logo />
      <nav className="flex items-center gap-1 text-[14px] text-muted">
        <Link href="/#how" className="hidden rounded-full px-3 py-2 hover:text-ink sm:block">How it works</Link>
        <Link href="/proof" className="rounded-full px-3 py-2 hover:text-ink">Proof</Link>
        <Link href="/new" className="ml-1 rounded-full bg-forest px-4 py-2 font-medium text-white hover:bg-forest-2">Start a semester</Link>
      </nav>
    </header>
  );
}

export function Button({ children, onClick, disabled, kind = "primary", href, type, className = "" }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; kind?: "primary" | "quiet" | "ghost"; href?: string; type?: "submit"; className?: string }) {
  const k = {
    primary: "bg-forest text-white hover:bg-forest-2 disabled:bg-faint/60",
    quiet: "bg-card text-ink border border-line hover:border-faint",
    ghost: "text-forest underline underline-offset-4 hover:text-forest-2",
  }[kind];
  const c = `inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold transition-colors disabled:cursor-not-allowed ${kind === "ghost" ? "h-auto px-0" : ""} ${k} ${className}`;
  // /demo is a route handler that may open a new plan, so it gets a plain link: no prefetch, no client routing
  if (href === "/demo") return <a href={href} className={c}>{children}</a>;
  return href ? <Link href={href} className={c}>{children}</Link> : <button type={type ?? "button"} onClick={onClick} disabled={disabled} className={c}>{children}</button>;
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-3xl border border-line bg-card p-5 sm:p-6 ${className}`}>{children}</div>;
}

export function Pill({ tone, children }: { tone: "green" | "amber" | "ink" | "faint" | "red" | "forest"; children: React.ReactNode }) {
  const t = { green: "bg-mint text-forest", forest: "bg-forest text-white", amber: "bg-amber-soft text-amber", ink: "bg-ink text-white", faint: "bg-paper text-muted border border-line", red: "bg-red-soft text-red" }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${t}`}>{children}</span>;
}

/** Labels where a number came from, so live data, quotes and test settlement are never confused. */
export const COINGECKO = "https://www.coingecko.com?utm_source=semester&utm_medium=referral";

export function Source({ kind }: { kind: "coingecko" | "jupiter" | "devnet" | "simulated" }) {
  const s = {
    coingecko: { icon: <Activity size={12} />, text: "Price data by CoinGecko (live)", cls: "bg-mint-2 text-forest border-mint" },
    jupiter: { icon: <Radio size={12} />, text: "Live Jupiter quote · mainnet · not executed", cls: "bg-paper text-ink border-line" },
    devnet: { icon: <FlaskConical size={12} />, text: "Settles on devnet in test USDC", cls: "bg-amber-soft text-amber border-amber/20" },
    simulated: { icon: <FlaskConical size={12} />, text: "Mainnet simulation only", cls: "bg-paper text-muted border-line" },
  }[kind];
  const c = `inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${s.cls}`;
  // CoinGecko attribution guide: linked, next to the data it describes
  if (kind === "coingecko") return <a href={COINGECKO} target="_blank" rel="noreferrer" className={`${c} hover:underline`}>{s.icon}{s.text}</a>;
  return <span className={c}>{s.icon}{s.text}</span>;
}

export function WalletChoice({ purpose }: { purpose: string }) {
  const s = useSigner();
  if (s.publicKey) {
    return (
      <div className="flex items-center justify-between rounded-2xl bg-mint-2 px-4 py-3 text-[14px]">
        <span className="flex items-center gap-2 text-muted"><Wallet size={16} className="text-forest" />{s.isTest ? "Test wallet" : "Wallet"} <span className="font-mono text-ink">{short(s.publicKey)}</span></span>
        {s.isTest ? <button className="text-muted underline" onClick={() => s.setMode(null)}>Switch</button> : <span className="font-medium text-forest">Connected</span>}
      </div>
    );
  }
  return (
    <div className="space-y-3 text-center">
      <p className="text-[14px] text-muted">{purpose}</p>
      <div className="flex justify-center"><WalletMultiButton>Connect a wallet</WalletMultiButton></div>
      <button className="text-[14px] font-medium text-forest underline underline-offset-4" onClick={() => s.setMode("test")}>No wallet? Use a test wallet in this browser</button>
      <p className="text-[12px] text-faint">You never need SOL. Semester&apos;s relayer pays the network fees.</p>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="mx-auto mt-auto w-full max-w-6xl px-4 pb-10 pt-16 sm:px-6">
      <div className="flex flex-col gap-3 border-t border-line pt-6 text-[12.5px] text-muted sm:flex-row sm:items-center sm:justify-between">
        <span className="flex items-center gap-2"><ShieldCheck size={15} className="text-forest" />Solana devnet with test USDC · Escrow not audited · <Link href="/proof" className="underline">Verify everything</Link></span>
        <span><a className="underline" href={COINGECKO} target="_blank" rel="noreferrer">Data provided by CoinGecko</a> · Quotes by Jupiter</span>
      </div>
    </footer>
  );
}
