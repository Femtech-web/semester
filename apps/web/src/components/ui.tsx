"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useSigner, short } from "@/lib/client";

const WalletMultiButton = dynamic(() => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton), { ssr: false });

export function Header({ right }: { right?: React.ReactNode }) {
  return (
    <header className="flex items-center justify-between py-5">
      <Link href="/" className="font-display text-[22px] font-semibold tracking-tight">Semester</Link>
      <div className="flex items-center gap-4 text-[14px] text-muted">{right ?? <Link href="/proof" className="hover:text-ink">Proof</Link>}</div>
    </header>
  );
}

export function Button({ children, onClick, disabled, kind = "primary", href, type }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; kind?: "primary" | "quiet"; href?: string; type?: "submit" }) {
  const cls = kind === "primary"
    ? "bg-ink text-paper hover:bg-black disabled:bg-faint"
    : "bg-card text-ink border border-line hover:border-faint";
  const c = `flex h-12 w-full items-center justify-center rounded-full px-5 text-[15px] font-medium transition-colors disabled:cursor-not-allowed ${cls}`;
  return href ? <Link href={href} className={c}>{children}</Link> : <button type={type ?? "button"} onClick={onClick} disabled={disabled} className={c}>{children}</button>;
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-line bg-card p-5 ${className}`}>{children}</div>;
}

export function WalletChoice({ purpose }: { purpose: string }) {
  const s = useSigner();
  if (s.publicKey) {
    return (
      <div className="flex items-center justify-between rounded-xl bg-paper px-4 py-3 text-[14px]">
        <span className="text-muted">{s.isTest ? "Test wallet" : "Wallet"} <span className="font-mono text-ink">{short(s.publicKey)}</span></span>
        {s.isTest ? <button className="text-muted underline" onClick={() => s.setMode(null)}>Switch</button> : <span className="text-green">Connected</span>}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-[14px] text-muted">{purpose}</p>
      <div className="flex justify-center"><WalletMultiButton>Connect a wallet</WalletMultiButton></div>
      <button className="w-full text-center text-[14px] text-muted underline underline-offset-4" onClick={() => s.setMode("test")}>No wallet? Use a test wallet in this browser</button>
      <p className="text-center text-[12px] text-faint">You never need SOL. Semester pays the network fees.</p>
    </div>
  );
}

export function Pill({ tone, children }: { tone: "green" | "amber" | "ink" | "faint" | "red"; children: React.ReactNode }) {
  const t = { green: "bg-green-soft text-green", amber: "bg-amber-soft text-amber", ink: "bg-ink text-paper", faint: "bg-paper text-muted border border-line", red: "bg-red-soft text-red" }[tone];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[12px] font-medium ${t}`}>{children}</span>;
}

export function Footer() {
  return (
    <footer className="mt-auto pt-10 text-center text-[12px] leading-relaxed text-faint">
      Running on Solana devnet with test dollars · Escrow program not audited<br />
      Market data by <a className="underline" href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko</a> · Quotes by Jupiter
    </footer>
  );
}
