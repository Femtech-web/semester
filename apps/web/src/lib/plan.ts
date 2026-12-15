// A plan's human details travel in its share link; their hash is stored on chain, so the page can prove they weren't edited.

export interface PlanMeta {
  v: 1;
  name: string;
  currency: string;
  weeklyLocal: number;
  rate: number;
  weeks: number;
  start: number;
  weekSecs: number;
}

export const CURRENCIES: { code: string; symbol: string; label: string }[] = [
  { code: "ngn", symbol: "₦", label: "Naira" },
  { code: "usd", symbol: "$", label: "US dollar" },
  { code: "gbp", symbol: "£", label: "Pound" },
  { code: "eur", symbol: "€", label: "Euro" },
  { code: "inr", symbol: "₹", label: "Rupee" },
  { code: "php", symbol: "₱", label: "Peso" },
  { code: "zar", symbol: "R", label: "Rand" },
];

export const symbolOf = (code: string) => CURRENCIES.find((c) => c.code === code)?.symbol ?? "";
export const DEMO_WEEK_SECS = 120;
export const REAL_WEEK_SECS = 604_800;

export const canonical = (m: PlanMeta) => JSON.stringify({ v: m.v, name: m.name, currency: m.currency, weeklyLocal: m.weeklyLocal, rate: m.rate, weeks: m.weeks, start: m.start, weekSecs: m.weekSecs });

export async function planHash(m: PlanMeta): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical(m))));
}

const b64url = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/"))));

export const encodeMeta = (m: PlanMeta) => b64url(canonical(m));
export function decodeMeta(p: string | null | undefined): PlanMeta | null {
  if (!p) return null;
  try { return JSON.parse(unb64url(p)); } catch { return null; }
}

export function money(n: number, currency: string) {
  const sym = symbolOf(currency);
  const digits = n >= 1000 ? 0 : 2;
  return `${sym}${n.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits === 0 ? 0 : 2 })}`;
}
export const usdc = (micro: bigint | number | string) => Number(micro) / 1e6;
